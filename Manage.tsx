import {suggestMore} from './headerSuggestions';
import React, {useRef, useState, useMemo} from 'react';
import {
  NativeModules,
  Text,
  TextInput,
  View,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import {Choices} from './Insights';
import {AccountPicker} from './AccountPicker';
import type {Workspace} from './accountModel';
import {fresh, preview, reviewedCsv, Draft} from './manageModel';
import {
  CANONICAL_FIELDS,
  buildMappedRows,
  createEmptyMapping,
  frequencies,
  mappingValidationMessage,
  ParsedImportData,
  parseDocument,
  reconcile,
  restoreMapping,
  suggestMapping,
} from './statement';
import {rupees} from './advancedAnalytics';
import {Reveal} from './Adaptive';

const modes = ['New transaction', 'Recurring', 'Bulk insert', 'Import file'];
const api = () => NativeModules.DebtCloud;
function Button({
  label,
  press,
  disabled,
  primary,
}: {
  label: string;
  press: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={press}
      style={[s.button, primary && s.primary, disabled && s.dim]}>
      <Text style={[s.bold, primary && s.white]}>{label}</Text>
    </Pressable>
  );
}
function Editor({
  row,
  update,
  catalog,
}: {
  row: Draft;
  update: (v: Partial<Draft>) => void;
  catalog: NonNullable<Workspace['catalog']>;
}) {
  const field = (
    key: 'date' | 'amount' | 'description' | 'notes' | 'start',
    label: string,
  ) => (
    <>
      <Text style={s.hint}>{label}</Text>
      <TextInput
        value={row[key] || ''}
        accessibilityLabel={label}
        onChangeText={v =>
          update(
            key === 'date' && row.start === row.date
              ? {date: v, start: v}
              : {[key]: v},
          )
        }
        style={s.input}
        keyboardType={key === 'amount' ? 'decimal-pad' : 'default'}
        maxLength={
          key === 'notes'
            ? 500
            : key === 'description'
            ? 200
            : key === 'amount'
            ? 14
            : 10
        }
      />
    </>
  );
  const found = catalog.filter(c =>
    row.categoryId
      ? c[0] === row.categoryId
      : c[1].toLowerCase() === (row.category || 'Uncategorized').toLowerCase(),
  );
  return (
    <View style={s.card}>
      {field('date', 'Date · YYYY-MM-DD')}
      {field('description', 'Description')}
      <Choices
        values={['Debit', 'Credit']}
        selected={
          row.type === 'credit' ? 'Credit' : row.type === 'debit' ? 'Debit' : ''
        }
        choose={v => update({type: v === 'Credit' ? 'credit' : 'debit'})}
      />
      {field('amount', 'Amount · ₹')}
      <Text style={s.hint}>
        Category
        {!found.length && row.category ? ' · Unknown ' + row.category : ''}
      </Text>
      <AccountPicker
        kind="category"
        all="Uncategorized"
        accounts={catalog.map(([id, name]) => ({id, name}))}
        selected={found.length === 1 ? found[0][0] : undefined}
        choose={id =>
          update({
            categoryId: id,
            category: catalog.find(c => c[0] === id)?.[1] || '',
          })
        }
      />
      {field('notes', 'Notes (optional)')}
      {!row.template && (
        <Choices
          values={['One time', 'Recurring']}
          selected={row.isRecurring ? 'Recurring' : 'One time'}
          choose={v => update({isRecurring: v === 'Recurring'})}
        />
      )}
      {row.isRecurring && (
        <>
          <Choices
            values={frequencies}
            selected={row.frequency}
            choose={frequency => update({frequency})}
          />
          {field('start', 'First recurring date · YYYY-MM-DD')}
        </>
      )}
    </View>
  );
}
export function Manage({
  data,
  loading,
  refresh,
  top,
}: {
  data: Workspace;
  loading: boolean;
  refresh: () => void;
  top: () => void;
}) {
  const [id, pick] = useState<number>();
  const [mode, setMode] = useState('');
  const [rows, setRows] = useState<Draft[]>([]);
  const [doc, setDoc] = useState<ParsedImportData>();
  const [mapping, map] = useState(createEmptyMapping);
  const [password, typePassword] = useState('');
  const [fileReady, ready] = useState(false);
  const [editing, edit] = useState(-1);
  const [page, go] = useState(0);
  const [message, tell] = useState('');
  const [busy, wait] = useState(false);
  const [ack, accept] = useState(false);
  const [review, confirm] = useState<number>();
  const lock = useRef(false);
  const accounts = data.accounts.filter(a => !a.archived);
  const bank = accounts.find(a => a.id === id);
  const catalog = data.catalog;
  const result = useMemo(
    () => bank && preview(bank, rows, catalog ?? []),
    [rows, bank, catalog],
  );
  const audit = useMemo(
    () => reconcile(doc ?? null, mapping, rows),
    [doc, mapping, rows],
  );
  const schema = JSON.stringify(doc?.columns || []);
  const validation = mappingValidationMessage(mapping);
  const file = mode === 'Import file';
  const bulk = mode === 'Bulk insert';
  const button = (
    label: string,
    press: () => void,
    disabled = false,
    primary = false,
  ) => <Button {...{label, press, disabled: busy || disabled, primary}} />;
  function change(next: Draft[]) {
    setRows(next);
    accept(false);
    confirm(undefined);
    tell('');
  }
  function start(next: string) {
    setMode(next);
    setDoc(undefined);
    map(createEmptyMapping());
    ready(false);
    typePassword('');
    go(0);
    edit(next === 'Bulk insert' ? 0 : -1);
    change(
      next && next !== 'Import file'
        ? [{...fresh(data.today), isRecurring: next === 'Recurring'}]
        : [],
    );
    top();
  }
  function patch(i: number, v: Partial<Draft>) {
    change(rows.map((r, n) => (i === n ? {...r, ...v, keep: v.keep} : r)));
  }
  async function run(job: () => Promise<void>, failure: string) {
    if (lock.current) {
      return;
    }
    lock.current = true;
    wait(true);
    tell('');
    try {
      await job();
    } catch {
      tell(failure);
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  async function load() {
    const parsed = parseDocument(
      JSON.parse(await api().parseDocument(password)),
    );
    const saved = await api().mapping(JSON.stringify(parsed.columns), null);
    const restored = restoreMapping(parsed.columns, saved);
    map(restored ?? suggestMapping(parsed.columns));
    setDoc(parsed);
    typePassword('');
    ready(false);
    tell(
      restored
        ? 'Saved column layout applied.'
        : 'Check the suggested columns.',
    );
    top();
  }
  function chooseFile() {
    run(async () => {
      if (await api().chooseDocument(null)) {
        ready(true);
        await load();
      }
    }, 'Could not read the file. For a protected PDF enter its password and retry. Use a text PDF, CSV, XLS or XLSX up to 8 MB.');
  }
  function save() {
    if (
      !bank ||
      !data.manage ||
      !review ||
      loading ||
      review !== data.version ||
      !result ||
      result.blocked ||
      !result.selected.length
    ) {
      return;
    }
    const dates = result.selected.map(r => r.date).sort();
    const payload = {
      account: bank.id,
      version: review,
      rows: result.selected,
      audit:
        file || bulk
          ? {
              format: doc?.fileType ?? 'manual',
              start: dates[0],
              end: dates[dates.length - 1],
              total: rows.length,
              inserted: dates.length,
              duplicates: result.duplicates,
              discarded: rows.length - dates.length,
              invalid: 0,
            }
          : undefined,
    };
    run(async () => {
      try {
        const count = await api().insert(JSON.stringify(payload));
        start('');
        tell(
          'Saved ' + count + ' to ' + bank.name + '. Refreshing the ledger.',
        );
      } catch {
        confirm(undefined);
        tell(
          'Save not confirmed. Check the refreshed ledger before trying again.',
        );
        top();
      } finally {
        refresh();
      }
    }, 'Could not refresh. Verify the ledger before retrying.');
  }

  const checks = result?.checked ?? [];
  const valid =
    result &&
    result.selected.length > 0 &&
    !result.blocked &&
    (!audit.issues.size || ack);
  const pageSize = 10;
  const shown = rows.slice(page * pageSize, (page + 1) * pageSize);
  const unknown = Array.from(
    new Set(
      rows
        .filter(
          r =>
            !r.ignored &&
            r.category &&
            !catalog?.some(
              c => c[1].toLowerCase() === r.category.toLowerCase(),
            ),
        )
        .map(r => r.category),
    ),
  );
  return (
    <View style={s.body}>
      {!bank && (
        <Text style={s.hint}>
          Choose an active account to add or import transactions.
        </Text>
      )}
      {!mode ? (
        <AccountPicker
          all="Select account"
          accounts={accounts}
          selected={id}
          choose={v => {
            pick(v);
            tell('');
          }}
        />
      ) : (
        <Text style={s.title}>
          {bank?.name} · {mode}
        </Text>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={s.warning}>
          {message}
        </Text>
      )}
      {busy && (
        <ActivityIndicator accessibilityLabel="Working" color="#106433" />
      )}
      {!data.manage && (
        <Text style={s.warning}>
          Preview only. Enable insert access with python3 provision.py --manage
          on your Mac.
        </Text>
      )}
      {mode && !busy ? button('Cancel and clear', () => start('')) : null}
      {bank &&
        !mode &&
        modes.map(name => (
          <Button
            key={name}
            label={name}
            press={() => start(name)}
            disabled={busy}
          />
        ))}
      {bank && !mode && (
        <Text style={s.hint}>
          Import bank statements from CSV, Excel (.xls or .xlsx) or text PDF.
          Review every batch before saving.
        </Text>
      )}
      {bank && mode && (
        <Reveal key={mode}>
          {file && !doc && (
            <View style={s.card}>
              <Text style={s.title}>Statement import</Text>
              <Text style={s.hint}>
                Choose a local file up to 8 MB, 2,000 rows and 100 columns.
                Excel uses the first sheet. Unlock again after choosing the
                file.
              </Text>
              <TextInput
                accessibilityLabel="PDF password"
                secureTextEntry
                autoCorrect={false}
                placeholder="PDF password (optional)"
                placeholderTextColor="#52665A"
                value={password}
                onChangeText={typePassword}
                style={s.input}
              />
              {button('Choose statement', chooseFile, false, true)}
              {fileReady &&
                button('Retry with password', () =>
                  run(
                    load,
                    'Unable to parse this file. Check password and format.',
                  ),
                )}
            </View>
          )}
          {doc && !rows.length && (
            <View style={s.card}>
              <Text style={s.title}>Map columns · {doc.rows.length} rows</Text>
              <Text style={s.hint}>
                Choose type and amount or both debit and credit. Unmapped
                columns are excluded.
              </Text>
              <Text style={s.bold}>First row sample</Text>
              {doc.columns.map((heading, i) => (
                <Text key={i} style={s.hint} numberOfLines={2}>
                  {heading} · {doc.rows[0]?.[i] || '—'}
                </Text>
              ))}
              {CANONICAL_FIELDS.map(({key, label}) => (
                <View key={key}>
                  <Text style={s.bold}>{label}</Text>
                  <Choices
                    values={['Skip', ...doc.columns]}
                    selected={mapping[key] || 'Skip'}
                    choose={v =>
                      map({...mapping, [key]: v === 'Skip' ? '' : v})
                    }
                  />
                </View>
              ))}
              {!!validation && <Text style={s.warning}>{validation}</Text>}
              {button('Suggest columns', () => {
                const {next, applied} = suggestMore(doc.columns, mapping);
                map(next);
                tell(
                  applied.length
                    ? 'Review column matches · ' + applied.join(', ')
                    : 'No further matches. Check the mapping below.',
                );
                top();
              })}
              {button(
                'Save layout',
                () =>
                  run(async () => {
                    await api().mapping(
                      schema,
                      JSON.stringify(
                        CANONICAL_FIELDS.map(f =>
                          doc.columns.indexOf(mapping[f.key]),
                        ),
                      ),
                    );
                    tell('Layout saved on this phone.');
                  }, 'Cannot save layout.'),
                !!validation,
              )}
              {button('Forget layout', () =>
                run(async () => {
                  await api().mapping(schema, '');
                  tell('Saved layout removed.');
                }, 'Cannot remove layout.'),
              )}
              {button(
                'Review rows',
                () => {
                  change(buildMappedRows(doc, mapping, String(bank.id)));
                  go(0);
                  top();
                },
                !!validation,
                true,
              )}
            </View>
          )}
          {!!rows.length && result && (
            <>
              {review === undefined ? (
                <>
                  {mode === 'Recurring' && !!bank.templates?.length && (
                    <View style={s.card}>
                      <Text style={s.bold}>
                        Record an existing recurring payment
                      </Text>
                      {bank.templates.map(
                        ([tid, description, amount, , , , category]) => (
                          <Button
                            key={tid}
                            label={description + ' · ' + rupees(amount)}
                            press={() =>
                              change([
                                {
                                  ...fresh(data.today),
                                  template: tid,
                                  description,
                                  category: category || '',
                                  amount: (Math.abs(amount) / 100).toFixed(2),
                                  type: amount < 0 ? 'debit' : 'credit',
                                },
                              ])
                            }
                          />
                        ),
                      )}
                      {button('New recurring schedule', () =>
                        start('Recurring'),
                      )}
                    </View>
                  )}
                  {file && (
                    <View style={s.card}>
                      {button('Back to mapping', () => {
                        change([]);
                        edit(-1);
                        top();
                      })}
                      <Text style={s.hint}>
                        {audit.summary} · Includes skipped rows
                      </Text>
                      {!!audit.issues.size &&
                        button(
                          ack
                            ? '✓ Balance differences reviewed'
                            : 'Acknowledge ' +
                                audit.issues.size +
                                ' balance differences',
                          () => accept(!ack),
                        )}
                      {unknown.slice(0, 5).map(name => (
                        <View key={name}>
                          <Text style={s.warning}>Map all “{name}” rows</Text>
                          <AccountPicker
                            kind="category"
                            accounts={(catalog ?? []).map(([value, label]) => ({
                              id: value,
                              name: label,
                            }))}
                            all="Uncategorized"
                            choose={value =>
                              change(
                                rows.map(r =>
                                  r.category === name
                                    ? {
                                        ...r,
                                        categoryId: value,
                                        category:
                                          catalog?.find(
                                            c => c[0] === value,
                                          )?.[1] || '',
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                        </View>
                      ))}
                    </View>
                  )}
                  {shown.map((r, n) => {
                    const i = page * pageSize + n;
                    const check = checks[i];
                    return (
                      <View key={i} style={s.card}>
                        {(bulk || file) && (
                          <Text style={s.bold}>
                            Row {i + 1} · {r.date} · {r.type} · {r.amount}
                          </Text>
                        )}
                        {(bulk || file) && (
                          <Text style={s.hint}>
                            {r.description} · {r.category || 'Uncategorized'}
                            {r.isRecurring ? ' · ' + r.frequency : ''}
                          </Text>
                        )}
                        {((!file && !bulk) || editing === i) && (
                          <Editor
                            row={r}
                            update={v => patch(i, v)}
                            catalog={catalog ?? []}
                          />
                        )}
                        {!!r.template && (
                          <Text style={s.hint}>
                            Linked to schedule #{r.template}
                          </Text>
                        )}
                        {!!check.error && !r.ignored && (
                          <Text style={s.warning}>{check.error}</Text>
                        )}
                        {check.past && (
                          <Text style={s.hint}>
                            Historical · No balance change
                          </Text>
                        )}
                        {audit.issues.has(i) && (
                          <Text style={s.warning}>{audit.issues.get(i)}</Text>
                        )}
                        {check.duplicate &&
                          !r.ignored &&
                          button(
                            r.keep
                              ? 'Keep duplicate ✓ · Tap to drop'
                              : 'Duplicate skipped · Keep anyway',
                            () => patch(i, {keep: !r.keep}),
                          )}
                        {(bulk || file) && (
                          <View style={s.actions}>
                            {button(
                              editing === i
                                ? 'Done editing'
                                : 'Edit row ' + (i + 1),
                              () => edit(editing === i ? -1 : i),
                            )}
                            {button(r.ignored ? 'Restore' : 'Skip row', () =>
                              patch(i, {ignored: !r.ignored}),
                            )}
                          </View>
                        )}
                      </View>
                    );
                  })}
                  <View style={s.actions}>
                    {page > 0 &&
                      button('Previous rows', () => {
                        go(page - 1);
                        top();
                      })}
                    {(page + 1) * pageSize < rows.length &&
                      button('Next rows', () => {
                        go(page + 1);
                        top();
                      })}
                  </View>
                  {bulk &&
                    button(
                      'Add another row',
                      () => {
                        edit(rows.length);
                        go(Math.floor(rows.length / pageSize));
                        change([...rows, fresh(data.today)]);
                      },
                      rows.length >= 2000,
                    )}
                  <Text style={s.hint}>
                    {result.blocked} invalid · {result.duplicates} duplicates ·{' '}
                    {rows.length - result.selected.length} excluded
                  </Text>
                  {file &&
                    button(
                      'Export reviewed CSV',
                      () =>
                        run(async () => {
                          await api().chooseDocument(reviewedCsv(result));
                        }, 'Could not export review.'),
                      !valid,
                    )}
                  {button(
                    'Review changes',
                    () => {
                      confirm(data.version);
                      top();
                    },
                    !valid || loading,
                    true,
                  )}
                </>
              ) : (
                <View style={s.card}>
                  <Text style={s.title}>
                    Confirm {result.selected.length} entries
                  </Text>
                  <Text style={s.bold}>
                    {bank.name} · #{bank.id}
                  </Text>
                  <Text style={s.hint}>
                    {result.historical} historical ·{' '}
                    {rows.length - result.selected.length} excluded
                  </Text>
                  <Text style={s.hint}>
                    Balance change {rupees(result.net)}
                  </Text>
                  <Text style={s.title}>
                    Projected {rupees(bank.balance + result.net)}
                  </Text>
                  {review !== data.version && (
                    <Text style={s.warning}>
                      Ledger refreshed. Review again before saving.
                    </Text>
                  )}
                  {button('Back to rows', () => confirm(undefined))}
                  {button(
                    'Confirm and save',
                    save,
                    !data.manage ||
                      loading ||
                      review !== data.version ||
                      !valid,
                    true,
                  )}
                </View>
              )}
            </>
          )}
        </Reveal>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  body: {gap: 8},
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    gap: 9,
    marginBottom: 10,
  },
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  input: {
    borderRadius: 10,
    borderColor: '#CEDDD1',
    borderWidth: 1,
    paddingHorizontal: 12,
    color: '#142D20',
    minHeight: 48,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#DCEFE3',
  },
  primary: {backgroundColor: '#10572C'},
  dim: {opacity: 0.5},
  bold: {fontWeight: '700', color: '#124F2C'},
  white: {color: 'white'},
  title: {fontSize: 18, fontWeight: '700', color: '#12351E'},
  warning: {color: '#9A3D1E'},
  hint: {color: '#466052'},
});
