package com.memorymap.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class AccountSessionStore {
    private static final String KEY_ALIAS = "memory-map-account-v1";
    private static final int IV_LENGTH = 12;
    private final SharedPreferences store;
    private final String slot;

    public AccountSessionStore(Context context, String slot) {
        store = context.getSharedPreferences("account_session", Context.MODE_PRIVATE);
        this.slot = slot;
    }

    private SecretKey key(boolean create) throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        SecretKey existing = (SecretKey) keys.getKey(KEY_ALIAS, null);
        if (existing != null) return existing;
        if (!create) throw new IOException("Account session key is unavailable");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    public String read() throws Exception {
        String stored = store.getString(slot, null);
        if (stored == null) return null;
        byte[] bytes = Base64.decode(stored, Base64.NO_WRAP);
        if (bytes.length < IV_LENGTH + 16) throw new IOException("Invalid encoded account session");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, bytes, 0, IV_LENGTH));
        cipher.updateAAD(slot.getBytes(StandardCharsets.UTF_8));
        return new String(cipher.doFinal(bytes, IV_LENGTH, bytes.length - IV_LENGTH), StandardCharsets.UTF_8);
    }

    public void write(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        cipher.updateAAD(slot.getBytes(StandardCharsets.UTF_8));
        byte[] iv = cipher.getIV();
        byte[] ciphertext = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        if (iv.length != IV_LENGTH) throw new IOException("Unexpected account session IV length");
        byte[] sealed = ByteBuffer.allocate(iv.length + ciphertext.length).put(iv).put(ciphertext).array();
        if (!store.edit().putString(slot, Base64.encodeToString(sealed, Base64.NO_WRAP)).commit()) {
            throw new IOException("Could not save account session");
        }
    }

    public void clear() throws IOException {
        if (!store.edit().remove(slot).commit()) throw new IOException("Could not remove account session");
    }
}
