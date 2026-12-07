import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { colors, radius, spacing } from '../theme';

type Props = TextInputProps & { label: string; error?: string | null; secure?: boolean };

const Input = forwardRef<TextInput, Props>(
  ({ label, error, secure, style, onFocus, onBlur, ...rest }, ref) => {
    const [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(!!secure);

    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>{label}</Text>
        <View style={[styles.field, focused && styles.focused, !!error && styles.errored]}>
          <TextInput
            ref={ref}
            style={[styles.input, style]}
            placeholderTextColor={colors.placeholder}
            secureTextEntry={hidden}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            {...rest}
          />
          {secure && (
            <Pressable onPress={() => setHidden((h) => !h)} hitSlop={12}>
              <Text style={styles.toggle}>{hidden ? 'Afficher' : 'Masquer'}</Text>
            </Pressable>
          )}
        </View>
        {!!error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }
);
Input.displayName = 'Input';
export default Input;

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { fontSize: 13, fontWeight: '600', color: colors.textSoft, marginBottom: 6, marginLeft: 4 },
  field: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: spacing.lg,
  },
  focused: { borderColor: colors.primary, backgroundColor: colors.white },
  errored: { borderColor: colors.danger },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 0 },
  toggle: { fontSize: 13, fontWeight: '700', color: colors.primary, marginLeft: spacing.sm },
  error: { fontSize: 12, color: colors.danger, marginTop: 4, marginLeft: 4 },
});