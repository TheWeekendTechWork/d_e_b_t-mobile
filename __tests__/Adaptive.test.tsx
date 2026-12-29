import React from 'react';
import {AccessibilityInfo, Modal} from 'react-native';
import {create, act, ReactTestRenderer} from 'react-test-renderer';
import {layoutFor, MotionSettings, Sheet} from '../Adaptive';

test('navigation responds to cover, keyboard, landscape and tablet windows', () => {
  expect(layoutFor(280, 620, 1)).toMatchObject({
    compact: true,
    rail: false,
    columns: false,
  });
  expect(layoutFor(360, 240, 1)).toMatchObject({short: true, rail: false});
  expect(layoutFor(680, 320, 1)).toMatchObject({rail: true, columns: false});
  expect(layoutFor(800, 1100, 1)).toMatchObject({rail: true, columns: true});
  expect(layoutFor(800, 1100, 1.6)).toMatchObject({rail: true, columns: false});
  expect(layoutFor(1280, 760, 1)).toMatchObject({rail: true, columns: true});
});

test('sheets respect reduced motion and unsubscribe on unmount', async () => {
  const read = jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  const remove = jest.fn();
  const source: {
    addEventListener: (
      name: 'reduceMotionChanged',
      listener: (value: boolean) => void,
    ) => {remove: () => void};
  } = AccessibilityInfo;
  const listen = jest
    .spyOn(source, 'addEventListener')
    .mockReturnValue({remove});
  let app!: ReactTestRenderer;
  try {
    await act(async () => {
      app = create(
        <MotionSettings>
          <Sheet visible animationType="slide" />
        </MotionSettings>,
      );
    });
    expect(app.root.findByType(Modal).props.animationType).toBe('none');
    const update = listen.mock.calls.find(
      ([name]) => name === 'reduceMotionChanged',
    )![1];
    act(() => update(false));
    expect(app.root.findByType(Modal).props.animationType).toBe('slide');
  } finally {
    act(() => app.unmount());
    listen.mockRestore();
    read.mockRestore();
  }
  expect(remove).toHaveBeenCalled();
});
