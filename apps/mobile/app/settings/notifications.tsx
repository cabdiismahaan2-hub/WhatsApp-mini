import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import type { UserProfile } from '../../../packages/shared/src/types';
import { useApp } from '../src/context/AppContext';
import { apiRequest } from '../src/lib/api';

export default function NotificationSettingsScreen() {
  const { user, t, isDark, refreshProfile } = useApp();

  const togglePref = async (key: keyof UserProfile['notificationPrefs'], val: boolean) => {
    await apiRequest('/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ notificationPrefs: { [key]: val } }),
    });
    await refreshProfile();
  };

  const rows: Array<{ key: keyof UserProfile['notificationPrefs']; label: string }> = [
    { key: 'newMessages', label: t.newMessageNotif },
    { key: 'groupMessages', label: t.groupNotif },
    { key: 'incomingCalls', label: t.callNotif },
    { key: 'statusUpdates', label: t.statusNotif },
    { key: 'soundEnabled', label: t.soundNotif },
  ];

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      {rows.map((row) => (
        <View key={row.key} style={styles.row}>
          <Text style={[styles.label, isDark && styles.textLight]}>{row.label}</Text>
          <Switch
            value={user?.notificationPrefs[row.key] ?? true}
            onValueChange={(val) => void togglePref(row.key, val)}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16 },
  darkBg: { backgroundColor: '#0B141A' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  label: { fontSize: 15, color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
});
