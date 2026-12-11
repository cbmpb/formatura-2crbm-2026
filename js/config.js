// Configurações do app. Este é o único arquivo que você precisa editar para trocar os PINs.

export const firebaseConfig = {
  apiKey: "AIzaSyCXTcxcjf9Jo5lEjh0V7t6qdU1YQAaWI2I",
  authDomain: "formatura-2crbm-2026.firebaseapp.com",
  databaseURL: "https://formatura-2crbm-2026-default-rtdb.firebaseio.com",
  projectId: "formatura-2crbm-2026",
  storageBucket: "formatura-2crbm-2026.firebasestorage.app",
  messagingSenderId: "90417770984",
  appId: "1:90417770984:web:b3806e3d1a64e6f5af745d"
};

// PIN do administrador: evita uso acidental da tela Admin (zerar registros, exportar).
// Não é uma proteção forte, pois fica visível no código do site.
// Se trocar o PIN, o aparelho vai pedir o PIN novo na próxima abertura do Admin.
export const PIN_ADMIN = "2026";

export const EVENTO = "Formatura do 2º CRBM 2026";
