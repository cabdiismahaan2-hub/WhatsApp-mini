import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { isValidPhoneNumber } from '../../../../packages/shared/src/phone';
import type { UserProfile } from '../../../../packages/shared/src/types';
import { useApp } from '../../src/context/AppContext';
import { apiRequest } from '../../src/lib/api';

export default function RegisterScreen() {
  const router = useRouter();
  const { t, language, loginWithToken, isDark } = useApp();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    setError('');
    setNotice('');
    if (!fullName.trim()) {
      setError(`${t.fullName} required`);
      return;
    }
    if (!isValidPhoneNumber(phoneNumber)) {
      setError(t.invalidPhone);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        accessToken: string;
        user: UserProfile;
        verificationRequired?: boolean;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          username: username.trim(),
          fullName: fullName.trim(),
          phoneNumber,
          language,
        }),
      });
      if (res.verificationRequired || !res.accessToken) {
        setNotice(t.verifyEmailNotice);
        return;
      }
      await loginWithToken(res.accessToken, res.user);
      router.replace('/(tabs)/chats');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, isDark && styles.darkBg]}>
      <Text style={[styles.heading, isDark && styles.textLight]}>{t.register}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <View style={styles.form}>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={`${t.fullName} *`}
          placeholderTextColor="#94A3B8"
          value={fullName}
          onChangeText={setFullName}
        />
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={`${t.phoneNumber} * (+252615000001)`}
          placeholderTextColor="#94A3B8"
          keyboardType="phone-pad"
          value={phoneNumber}
          onChangeText={setPhoneNumber}
        />
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={t.username}
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
          value={username}
          onChangeText={setUsername}
        />
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={t.email}
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          placeholder={`${t.password} *`}
          placeholderTextColor="#94A3B8"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <Pressable style={styles.submitBtn} onPress={handleRegister} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{t.register}</Text>}
        </Pressable>

        <Text style={styles.note}>{t.testPhoneAuthNote}</Text>

        <Pressable onPress={() => router.replace('/(auth)/login')}>
          <Text style={styles.linkText}>{t.login}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, justifyContent: 'center', backgroundColor: '#FFFFFF' },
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
  linkText: { color: '#0B6E4F', textAlign: 'center', marginTop: 12, fontWeight: '600' },
  error: { color: '#DC2626', marginBottom: 10, fontSize: 14 },
  notice: { color: '#0B6E4F', marginBottom: 10, fontSize: 14 },
  note: { color: '#64748B', fontSize: 12, textAlign: 'center', marginTop: 4 },
});
