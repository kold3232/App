import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { chatPhotoUrl } from '../lib/mediaUpload';
import { colors, radius } from '../theme';

/** A photo in a chat. Its link has to be asked for first, so it can fail on a bad connection. */
export function ChatPhoto({ stored }: { stored?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setFailed(false);
    if (!stored) {
      setFailed(true);
      return;
    }
    chatPhotoUrl(stored)
      .catch(() => null)
      .then((link) => {
        if (!current) return;
        setUrl(link);
        setFailed(!link);
      });
    return () => {
      current = false;
    };
  }, [stored, attempt]);

  if (failed) {
    return (
      <Pressable style={[styles.photo, styles.failed]} onPress={() => setAttempt((n) => n + 1)}>
        <Text style={styles.failedText}>Photo didn’t load. Tap to try again.</Text>
      </Pressable>
    );
  }
  if (!url) return <View style={styles.photo} />;
  return <Image source={{ uri: url }} style={styles.photo} resizeMode="cover" onError={() => setFailed(true)} />;
}

const styles = StyleSheet.create({
  photo: { width: 200, height: 200, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  failed: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  failedText: { color: colors.textMuted, textAlign: 'center' },
});
