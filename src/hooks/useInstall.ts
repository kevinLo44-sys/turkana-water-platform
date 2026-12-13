import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export function useInstall(): { prompt: (() => Promise<void>) | null; installed: boolean } {
  const [prompt, setPrompt] = useState<(() => Promise<void>) | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const update = () => setInstalled(media.matches || window.navigator.standalone === true);
    update();
    media.addEventListener('change', update);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      const deferred = event as BeforeInstallPromptEvent;
      setPrompt(() => () => deferred.prompt());
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => {
      media.removeEventListener('change', update);
      window.removeEventListener('beforeinstallprompt', onPrompt);
    };
  }, []);

  return { prompt, installed };
}
