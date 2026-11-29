/**
 * Host-owned translation catalogs for the application shell.
 */
export const HOST_TRANSLATIONS = {
  es: {
    tankos: {
      signIn: 'Iniciar sesión',
      recovery: 'Recuperar contraseña',
      account: 'Cuenta',
      language: 'Idioma',
      sessionLoading: 'Comprobando la sesión…',
      sessionError: 'No se pudo comprobar la sesión.',
      retrySession: 'Reintentar',
      refreshSession: 'Actualizar sesión',
      refreshFailed: 'No se pudo actualizar la sesión. Inténtalo de nuevo.',
      signedIn: 'Has iniciado sesión.',
      continueToAccount: 'Continuar a mi cuenta',
    },
  },
  en: {
    tankos: {
      signIn: 'Sign in',
      recovery: 'Recover password',
      account: 'Account',
      language: 'Language',
      sessionLoading: 'Checking your session…',
      sessionError: 'Unable to check your session.',
      retrySession: 'Try again',
      refreshSession: 'Refresh session',
      refreshFailed: 'Unable to refresh your session. Please try again.',
      signedIn: 'You are signed in.',
      continueToAccount: 'Continue to account',
    },
  },
} as const;
