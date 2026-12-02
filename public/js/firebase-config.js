// Firebase configuration for XTREME Gym Management System.
// By default DEMO_MODE = true runs against the local Node.js + SQLite REST API.
// To connect to your live Firebase project:
// 1. Replace firebaseConfig fields with your Firebase Web App credentials.
// 2. Set DEMO_MODE = false and run `firebase deploy`.

export const DEMO_MODE = true;

export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "your-xtreme-gym.firebaseapp.com",
  projectId: "your-xtreme-gym",
  storageBucket: "your-xtreme-gym.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000000000",
};

export function isFirebaseConfigured() {
  return (
    !DEMO_MODE &&
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith("YOUR_")
  );
}
