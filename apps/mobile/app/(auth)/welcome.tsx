import { useRouter } from 'expo-router';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../src/context/AppContext';

export default function WelcomeScreen() {
  const router = useRouter();
  const { t, language, setLanguage, isDark } = useApp();

  return (
    <SafeAreaView style={[styles.container, isDark && styles.containerDark]}>
      <View style={styles.langRow}>
        {(['so', 'en', 'ar'] as const).map((lang) => (
          <Pressable
            key={lang}
            onPress={() => void setLanguage(lang)}
            style={[styles.langBtn, language === lang && styles.langBtnActive]}
          >
            <Text style={[styles.langText, language === lang && styles.langTextActive]}>
              {lang === 'so' ? 'Somali' : lang === 'en' ? 'English' : 'العربية'}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.hero}>
        <Image
          source={require('../../../../src/assets/images/app_icon_emblem_1796557316007.jpg')}
          style={styles.emblem}
        />
        <Text style={[styles.title, isDark && styles.textLight]}>{t.welcomeTitle}</Text>
        <Text style={[styles.subtitle, isDark && styles.textMuted]}>{t.welcomeSubtitle}</Text>
      </View>

      <View style={styles.actions}>
        <Pressable style={styles.primaryBtn} onPress={() => router.push('/(auth)/register')}>
          <Text style={styles.primaryBtnText}>{t.register}</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => router.push('/(auth)/login')}>
          <Text style={styles.secondaryBtnText}>{t.login}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', padding: 24, justifyContent: 'space-between' },
  containerDark: { backgroundColor: '#0B141A' },
  langRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 12 },
  langBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#CBD5E1' },
  langBtnActive: { backgroundColor: '#0B6E4F', borderColor: '#0B6E4F' },
  langText: { color: '#334155', fontSize: 13, fontWeight: '600' },
  langTextActive: { color: '#FFFFFF' },
  hero: { alignItems: 'center', gap: 14 },
  emblem: { width: 104, height: 104, borderRadius: 26 },
  title: { fontSize: 26, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  subtitle: { fontSize: 15, color: '#475569', textAlign: 'center', lineHeight: 22 },
  textLight: { color: '#F8FAFC' },
  textMuted: { color: '#94A3B8' },
  actions: { gap: 12, marginBottom: 16 },
  primaryBtn: { backgroundColor: '#0B6E4F', paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondaryBtn: { borderWidth: 1, borderColor: '#0B6E4F', paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  secondaryBtnText: { color: '#0B6E4F', fontSize: 16, fontWeight: '700' },
});
