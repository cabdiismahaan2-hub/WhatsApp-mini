import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function LoginScreen() {
  const router = useRouter();
  const { t, loginWithToken, isDark } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      await loginWithToken(res.accessToken, res.user);
      router.replace('/(tabs)/chats');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <Text style={[styles.heading, isDark && styles.textLight]}>{t.login}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.form}>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={t.phoneOrEmail}
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
          keyboardType="default"
          value={identifier}
          onChangeText={setIdentifier}
        />
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={t.password}
          placeholderTextColor="#94A3B8"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <Pressable style={styles.submitBtn} onPress={handleLogin} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{t.login}</Text>}
        </Pressable>

        <Text style={styles.note}>{t.testPhoneAuthNote}</Text>

        <Pressable onPress={() => router.push('/(auth)/forgot-password')}>
          <Text style={styles.linkText}>{t.forgotPassword}</Text>
        </Pressable>
        <Pressable onPress={() => router.replace('/(auth)/register')}>
          <Text style={styles.linkText}>{t.register}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#FFFFFF' },
  darkBg: { backgroundColor: '#0B141A' },
  heading: { fontSize: 26, fontWeight: '700', color: '#0F172A', marginBottom: 18 },
  textLight: { color: '#F8FAFC' },
  form: { gap: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: '#0F172A',
  },
  inputDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  submitBtn: { backgroundColor: '#0B6E4F', paddingVertical: 15, borderRadius: 10, alignItems: 'center', marginTop: 6 },
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  note: { color: '#64748B', fontSize: 12, textAlign: 'center', marginTop: 4 },
  linkText: { color: '#0B6E4F', textAlign: 'center', marginTop: 10, fontWeight: '600' },
  error: { color: '#DC2626', marginBottom: 10, fontSize: 14 },
});
