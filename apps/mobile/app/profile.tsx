import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../src/context/AppContext';
import { API_BASE_URL, apiRequest } from '../src/lib/api';
import { uploadMobileFile } from '../src/lib/mediaUpload';

export default function ProfileScreen() {
  const { user, t, isDark, refreshProfile } = useApp();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const saveProfile = async () => {
    setStatusMsg('');
    setErrorMsg('');
    try {
      await apiRequest('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, username, phoneNumber, bio }),
      });
      await refreshProfile();
      setStatusMsg('✓');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile');
    }
  };

  const uploadAvatar = async () => {
    setErrorMsg('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      const fileName = asset.fileName || `avatar_${Date.now()}.jpg`;
      const mimeType = asset.mimeType || 'image/jpeg';

      const uploaded = await uploadMobileFile({
        uri: asset.uri,
        fileName,
        mimeType,
        fileSize: asset.fileSize || 102400,
        bucket: 'avatars',
      });

      await apiRequest('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: uploaded.signedReadUrl }),
      });
      await refreshProfile();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload avatar');
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, isDark && styles.darkBg]}>
      {errorMsg ? <Text style={{ color: '#DC2626', fontSize: 13 }}>{errorMsg}</Text> : null}
      <Pressable style={styles.avatarWrap} onPress={() => void uploadAvatar()}>
        {user?.avatarUrl ? (
          <Image
            source={{
              uri: user.avatarUrl.startsWith('http') ? user.avatarUrl : `${API_BASE_URL}${user.avatarUrl}`,
            }}
            style={styles.avatarImg}
          />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarInitials}>
              {(user?.fullName || 'IX').slice(0, 2).toUpperCase()}
            </Text>
          </View>
        )}
      </Pressable>

      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        value={fullName}
        onChangeText={setFullName}
        placeholder={t.fullName}
      />
      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        value={username}
        onChangeText={setUsername}
        placeholder={t.username}
      />
      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        value={phoneNumber}
        onChangeText={setPhoneNumber}
        placeholder={t.phoneNumber}
      />
      <TextInput
        style={[styles.input, isDark && styles.inputDark]}
        value={bio}
        onChangeText={setBio}
        placeholder={t.bio}
        multiline
      />

      <Pressable style={styles.saveBtn} onPress={() => void saveProfile()}>
        <Text style={styles.saveBtnText}>{t.saveChanges} {statusMsg}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, gap: 14, backgroundColor: '#FFFFFF' },
  darkBg: { backgroundColor: '#0B141A' },
  avatarWrap: { alignSelf: 'center', marginVertical: 12 },
  avatarImg: { width: 96, height: 96, borderRadius: 48 },
  avatarPlaceholder: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#0B6E4F', alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { color: '#FFFFFF', fontSize: 28, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 13, fontSize: 15 },
  inputDark: { borderColor: '#334155', backgroundColor: '#111B21', color: '#F8FAFC' },
  saveBtn: { backgroundColor: '#0B6E4F', paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
