export const environment = {
  production: false,
  useFirebaseEmulators: true,
  firebase: {
    apiKey: 'demo-api-key',
    authDomain: 'demo-tankos.firebaseapp.com',
    projectId: 'demo-tankos',
    storageBucket: 'demo-tankos.firebasestorage.app',
    messagingSenderId: '000000000000',
    appId: '1:000000000000:web:0000000000000000000000',
  },
} as const;
