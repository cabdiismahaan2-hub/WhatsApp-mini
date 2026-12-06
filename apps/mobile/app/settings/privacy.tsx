import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { PrivacyVisibility, UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function PrivacySettingsScreen() {
  const { user, t, isDark, refreshProfile } = useApp();
  const [blocked, setBlocked] = useState<UserProfile[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const loadBlocked = useCallback(async () => {
    try {
      const res = await apiRequest<{ users: UserProfile[] }>('/users/me/blocks');
      setBlocked(res.users);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load blocked users');
    }
  }, []);

  useEffect(() => {
    void loadBlocked();
  }, [loadBlocked]);

  const updatePrivacy = async (patch: Partial<UserProfile['privacy']>) => {
    setErrorMsg('');
    try {
      await apiRequest('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ privacy: patch }),
      });
      await refreshProfile();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update privacy settings');
    }
  };

  const cycleVisibility = (current: PrivacyVisibility): PrivacyVisibility =>
    current === 'everyone' ? 'contacts' : current === 'contacts' ? 'nobody' : 'everyone';

  const unblock = async (uid: string) => {
    setErrorMsg('');
    try {
      await apiRequest(`/users/${uid}/block`, { method: 'DELETE' });
      await loadBlocked();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to unblock user');
    }
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      {errorMsg ? <Text style={{ color: '#DC2626', fontSize: 13 }}>{errorMsg}</Text> : null}
      <Pressable
        style={styles.row}
        onPress={() =>
          user && void updatePrivacy({ lastSeenVisibility: cycleVisibility(user.privacy.lastSeenVisibility) })
        }
      >
        <Text style={[styles.label, isDark && styles.textLight]}>{t.lastSeenPrivacy}</Text>
        <Text style={styles.value}>{user?.privacy.lastSeenVisibility}</Text>
      </Pressable>

      <Pressable
        style={styles.row}
        onPress={() =>
          user &&
          void updatePrivacy({ profilePhotoVisibility: cycleVisibility(user.privacy.profilePhotoVisibility) })
        }
      >
        <Text style={[styles.label, isDark && styles.textLight]}>{t.profilePhotoPrivacy}</Text>
        <Text style={styles.value}>{user?.privacy.profilePhotoVisibility}</Text>
      </Pressable>

      <View style={styles.row}>
        <Text style={[styles.label, isDark && styles.textLight]}>{t.readReceipts}</Text>
        <Switch
          value={user?.privacy.readReceiptsEnabled ?? true}
          onValueChange={(val) => void updatePrivacy({ readReceiptsEnabled: val })}
        />
      </View>

      <Text style={[styles.section, isDark && styles.textLight]}>{t.blockedUsers}</Text>
      <FlatList
        data={blocked}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={[styles.label, isDark && styles.textLight]}>{item.fullName}</Text>
            <Pressable onPress={() => void unblock(item.id)}>
              <Text style={styles.unblock}>{t.unblock}</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 16, gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  label: { fontSize: 15, color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  value: { color: '#0B6E4F', fontWeight: '700' },
  section: { fontSize: 16, fontWeight: '700', marginTop: 12, color: '#0F172A' },
  unblock: { color: '#0B6E4F', fontWeight: '700' },
});
