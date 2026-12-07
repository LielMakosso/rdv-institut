import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Avatar from '../../components/Avatar';
import Button from '../../components/Button';
import FadeInUp from '../../components/FadeInUp';
import Screen from '../../components/Screen';
import { useAuth } from '../../context/AuthContext';
import { colors, radius, spacing } from '../../theme';

export default function ProfilScreen() {
  const { user, logout } = useAuth();
  if (!user) return null;

  return (
    <Screen>
      <FadeInUp>
        <View style={styles.top}>
          <Avatar name={user.fullName} size={96} />
          <Text style={styles.name}>{user.fullName}</Text>
          <Text style={styles.phone}>{user.phone}</Text>
          {user.role === 'admin' && (
            <View style={styles.chip}>
              <Text style={styles.chipText}>Administrateur</Text>
            </View>
          )}
        </View>
      </FadeInUp>

      <FadeInUp delay={120}>
        <View style={styles.card}>
          <Text style={styles.cardText}>
            La modification du profil et la photo arrivent à une prochaine étape.
          </Text>
        </View>
        <Button title="Se déconnecter" variant="danger" onPress={logout} />
      </FadeInUp>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', marginVertical: spacing.xl },
  name: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: spacing.lg },
  phone: { fontSize: 15, color: colors.textSoft, marginTop: 4 },
  chip: { marginTop: spacing.md, backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  chipText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, marginBottom: spacing.lg },
  cardText: { fontSize: 14, color: colors.textSoft, lineHeight: 20 },
});