import React, {useState} from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {Sheet} from './Adaptive';

type Item = {id: number; name: string; archived?: boolean};
export function AccountPicker({
  kind = 'account',
  accounts,
  selected,
  choose,
  all,
}: {
  kind?: 'account' | 'category';
  accounts: Item[];
  selected?: number;
  choose: (id?: number) => void;
  all: string;
}) {
  const [open, show] = useState(false);
  const [query, search] = useState('');
  const current = accounts.find(a => a.id === selected);
  const label = (item: Item) =>
    item.name + (item.archived ? ' (archived)' : '');
  const caption = current
    ? label(current) +
      (accounts.some(a => a.id !== current.id && a.name === current.name)
        ? ' · #' + current.id
        : '')
    : all;
  function close() {
    show(false);
    search('');
  }
  function option(item?: Item) {
    const checked = current?.id === item?.id;
    const name = item ? label(item) + ' · #' + item.id : all;
    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{checked}}
        accessibilityLabel={name}
        onPress={() => {
          choose(item?.id);
          close();
        }}
        style={[s.row, checked && s.selected]}>
        <Text style={s.name}>{name}</Text>
        {checked && <Text style={s.green}>✓</Text>}
      </Pressable>
    );
  }
  return (
    <>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel={'Select ' + kind}
        accessibilityValue={{text: caption}}
        accessibilityState={{expanded: open}}
        onPress={() => show(true)}
        style={[s.row, s.field]}>
        <Text style={s.name} numberOfLines={1}>
          {caption}
        </Text>
        <Text style={s.green}>▾</Text>
      </Pressable>
      {open && (
        <Sheet transparent visible animationType="fade" onRequestClose={close}>
          <View style={s.backdrop}>
            <Pressable
              accessibilityLabel="Dismiss account list"
              style={StyleSheet.absoluteFill}
              onPress={close}
            />
            <View style={s.menu}>
              <View style={s.head}>
                <TextInput
                  accessibilityLabel={
                    'Search ' + (kind === 'account' ? 'accounts' : 'categories')
                  }
                  placeholder={
                    kind === 'account' ? 'Search accounts' : 'Search categories'
                  }
                  placeholderTextColor="#52665A"
                  value={query}
                  onChangeText={search}
                  style={s.search}
                  autoCorrect={false}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close account list"
                  onPress={close}
                  style={s.close}>
                  <Text style={s.name}>Close</Text>
                </Pressable>
              </View>
              <FlatList
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                data={accounts.filter(a =>
                  (label(a) + ' #' + a.id)
                    .toLowerCase()
                    .includes(query.trim().toLowerCase()),
                )}
                keyExtractor={item => String(item.id)}
                renderItem={({item}) => option(item)}
                ListHeaderComponent={query.trim() ? null : option()}
                ListEmptyComponent={<Text style={s.empty}>No matches</Text>}
              />
            </View>
          </View>
        </Sheet>
      )}
    </>
  );
}
const s = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  field: {
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#CEDDD1',
    marginBottom: 8,
  },
  name: {color: '#163824', fontWeight: '600', flexShrink: 1},
  green: {color: '#146B32', fontSize: 18, marginLeft: 'auto'},
  selected: {backgroundColor: '#DDF1E3'},
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(12,24,17,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  menu: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: 'white',
    borderRadius: 18,
    padding: 10,
  },
  head: {flexDirection: 'row', alignItems: 'center', marginBottom: 6},
  search: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 12,
    backgroundColor: '#F0F5F0',
    color: '#17231B',
    borderRadius: 12,
  },
  close: {minHeight: 48, paddingHorizontal: 10, justifyContent: 'center'},
  empty: {padding: 14, color: '#52665A'},
});
