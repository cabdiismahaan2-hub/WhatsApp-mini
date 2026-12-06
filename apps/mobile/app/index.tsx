import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../src/context/AppContext';

export default function SplashScreen() {
  const router = useRouter();
  const { user, loading, t } = useApp();

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.replace('/(tabs)/chats');
    } else {
      router.replace('/(auth)/welcome');
    }
  }, [loading, router, user]);

  return (
    <View style={styles.container}>
      <Image
        source={require('../../../src/assets/images/app_icon_emblem_1796557316007.jpg')}
        style={styles.logo}
      />
      <Text style={styles.title}>{t.appName}</Text>
      <Text style={styles.subtitle}>{t.tagline}</Text>
      <ActivityIndicator size="large" color="#FFFFFF" style={styles.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B6E4F',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logo: { width: 96, height: 96, borderRadius: 24, marginBottom: 20 },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: '#D1FAE5', fontSize: 14, marginTop: 8, textAlign: 'center' },
  spinner: { marginTop: 32 },
});
