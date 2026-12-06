import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { t, isDark } = useApp();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset link');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, isDark && styles.darkBg]}>
      <Text style={[styles.heading, isDark && styles.textLight]}>{t.forgotPassword}</Text>
      <Text style={[styles.hint, isDark && styles.muted]}>{t.resetPasswordHint}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.success}>{message}</Text> : null}

      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        placeholder={t.email}
        placeholderTextColor="#94A3B8"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />

      <Pressable style={styles.submitBtn} onPress={handleSubmit} disabled={loading}>
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{t.sendResetLink}</Text>}
      </Pressable>

      <Pressable onPress={() => router.back()}>
        <Text style={styles.linkText}>{t.login}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#FFFFFF', gap: 12 },
  darkBg: { backgroundColor: '#0B141A' },
  heading: { fontSize: 24, fontWeight: '700', color: '#0F172A' },
  textLight: { color: '#F8FAFC' },
  hint: { fontSize: 14, color: '#475569' },
  muted: { color: '#94A3B8' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15 },
  inputDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  submitBtn: { backgroundColor: '#0B6E4F', paddingVertical: 15, borderRadius: 10, alignItems: 'center' },
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  linkText: { color: '#0B6E4F', textAlign: 'center', marginTop: 8, fontWeight: '600' },
  error: { color: '#DC2626' },
  success: { color: '#0B6E4F' },
});
