/** Traduz o código de erro do login do Google. Vazio quando a própria pessoa fechou a janela. */
export function loginErrorMessage(code?: string): string {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/unauthorized-domain':
      return 'O login não está liberado neste endereço de teste. Entre pelo site oficial da Aquvaris.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Libere os pop-ups deste site e tente de novo.';
    case 'auth/network-request-failed':
      return 'Sem conexão com o Google. Confira a internet e tente de novo.';
    default:
      return `Não foi possível entrar. Tente de novo.${code ? ` (${code})` : ''}`;
  }
}
