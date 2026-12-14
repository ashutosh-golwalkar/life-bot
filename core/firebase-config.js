// Firebase web config for sharing.
// The API key is NOT stored in git: the deploy workflow (.github/workflows/deploy.yml) replaces the
// placeholder below with the FIREBASE_API_KEY repository secret when it publishes the site.
// Left as a placeholder (e.g. when running locally), sharing is switched off.
const apiKey = '__FIREBASE_API_KEY__';

export default apiKey.startsWith('__') ? null : {
  apiKey,
  authDomain: 'life-bot-c0c13.firebaseapp.com',
  projectId: 'life-bot-c0c13',
  storageBucket: 'life-bot-c0c13.firebasestorage.app',
  messagingSenderId: '778472552077',
  appId: '1:778472552077:web:66906ef634beb129cdd4c4',
};
