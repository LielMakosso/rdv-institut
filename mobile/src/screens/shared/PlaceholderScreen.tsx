import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Screen from '../../components/Screen';
import { colors, radius, spacing } from '../../theme';

type Props = { emoji: string; title: string; message: string };

export default function PlaceholderScreen({ emoji, title, message }: Props) {
  return (
    <Screen scroll={false}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.box}>
        <Text style={styles.emoji}>{emoji}</Text>
        <Text style={styles.message}>{message}</Text>
        <Text style={styles.soon}>Écran construit à une prochaine étape.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.5, marginBottom: spacing.xl },
  box: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xxl, alignItems: 'center' },
  emoji: { fontSize: 44, marginBottom: spacing.md },
  message: { fontSize: 15, color: colors.text, textAlign: 'center', lineHeight: 22 },
  soon: { fontSize: 12, color: colors.textSoft, marginTop: spacing.md },
});