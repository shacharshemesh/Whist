import { useEffect } from 'react';

/**
 * When it becomes this player's turn: a short buzz on phones, and while the tab is in the background
 * its title flashes until the player comes back.
 */
export function useTurnAlert(myTurn: boolean, message: string) {
  useEffect(() => {
    if (!myTurn) return;
    // Missing on iPhones; elsewhere it only works after the player has touched the page, which they have by now.
    navigator.vibrate?.(150);

    const title = document.title;
    let timer: number | undefined;
    const update = () => {
      clearInterval(timer);
      document.title = title;
      if (!document.hidden) return;
      let showMessage = true;
      document.title = message;
      timer = window.setInterval(() => {
        showMessage = !showMessage;
        document.title = showMessage ? message : title;
      }, 1000);
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      document.title = title;
    };
  }, [myTurn, message]);
}
