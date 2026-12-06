import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, t, language, setLanguage, themeMode, setThemeMode, isDark, logout } = useApp();

  const handleDeleteAccount = () => {
    Alert.alert(t.deleteAccount, t.deleteAccountWarning, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.confirm,
        style: 'destructive',
        onPress: async () => {
          await apiRequest('/users/me', { method: 'DELETE' });
          await logout();
          router.replace('/(auth)/welcome');
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, isDark && styles.darkBg]}>
      <Pressable style={styles.card} onPress={() => router.push('/profile')}>
        <Text style={[styles.title, isDark && styles.textLight]}>{user?.fullName}</Text>
        <Text style={styles.sub}>
          {user?.phoneNumber ? `${user.phoneNumber} · ` : ''}@{user?.username} · {t.profile}
        </Text>
      </Pressable>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, isDark && styles.textLight]}>{t.language}</Text>
        <View style={styles.row}>
          {(['so', 'en', 'ar'] as const).map((lang) => (
            <Pressable
              key={lang}
              style={[styles.chip, language === lang && styles.chipActive]}
              onPress={() => void setLanguage(lang)}
            >
              <Text style={[styles.chipText, language === lang && styles.chipTextActive]}>
                {lang === 'so' ? 'Somali' : lang === 'en' ? 'English' : 'العربية'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, isDark && styles.textLight]}>{t.appearance}</Text>
        <View style={styles.row}>
          {(['light', 'dark', 'system'] as const).map((mode) => (
            <Pressable
              key={mode}
              style={[styles.chip, themeMode === mode && styles.chipActive]}
              onPress={() => setThemeMode(mode)}
            >
              <Text style={[styles.chipText, themeMode === mode && styles.chipTextActive]}>
                {mode === 'light' ? t.lightMode : mode === 'dark' ? t.darkMode : 'System'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Pressable style={styles.navItem} onPress={() => router.push('/settings/privacy')}>
        <Text style={[styles.navText, isDark && styles.textLight]}>{t.privacy}</Text>
      </Pressable>

      <Pressable style={styles.navItem} onPress={() => router.push('/settings/notifications')}>
        <Text style={[styles.navText, isDark && styles.textLight]}>{t.notifications}</Text>
      </Pressable>

      <Pressable
        style={styles.logoutBtn}
        onPress={async () => {
          await logout();
          router.replace('/(auth)/welcome');
        }}
      >
        <Text style={styles.logoutText}>{t.logout}</Text>
      </Pressable>

      <Pressable style={styles.deleteBtn} onPress={() => void handleDeleteAccount()}>
        <Text style={styles.deleteText}>{t.deleteAccount}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 16, gap: 16, backgroundColor: '#FFFFFF' },
  darkBg: { backgroundColor: '#0B141A' },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  title: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  sub: { fontSize: 14, color: '#64748B', marginTop: 4 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  row: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#CBD5E1', alignItems: 'center' },
  chipActive: { backgroundColor: '#0B6E4F', borderColor: '#0B6E4F' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  navItem: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  navText: { fontSize: 16, fontWeight: '600', color: '#0F172A' },
  logoutBtn: { borderWidth: 1, borderColor: '#0B6E4F', paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  logoutText: { color: '#0B6E4F', fontWeight: '700' },
  deleteBtn: { borderWidth: 1, borderColor: '#DC2626', paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  deleteText: { color: '#DC2626', fontWeight: '700' },
});
