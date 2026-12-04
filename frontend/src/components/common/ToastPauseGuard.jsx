import { useEffect, useRef } from 'react';
import { useToaster } from 'react-hot-toast';

// react-hot-toast pausa TODAS las notificaciones cuando el ratón entra en una
// (mouseenter) y solo las reanuda con el mouseleave. Si ese evento se pierde,
// la pausa se queda puesta y ninguna notificación se cierra hasta volver a
// pasar el ratón (issue #55).
//
// Este componente quita una pausa que se haya quedado colgada: cuando el ratón
// se mueve fuera de las notificaciones, sale de la ventana o la pestaña deja
// de verse, espera un momento y, si la pausa sigue puesta y el ratón sigue
// fuera, la termina.
//
// La espera es necesaria: endPause de la librería mira el pausedAt de su
// último render. Si se llama justo después de que el propio Toaster haya
// quitado la pausa (en el mismo movimiento del ratón), aún cree que está en
// pausa, la termina por segunda vez y la librería calcula una pausa de
// "ahora - 0" ms: la notificación no se cierra nunca. Tras la espera, React ya
// ha vuelto a renderizar y endPause no hace nada si no hay pausa.
//
// Debe recibir las mismas toastOptions que el <Toaster>: useToaster también
// programa los cierres, y con otras duraciones los adelantaría.
const ESPERA_MS = 300;

export const ToastPauseGuard = ({ toastOptions }) => {
  const { handlers } = useToaster(toastOptions);
  const endPause = useRef(handlers.endPause);
  endPause.current = handlers.endPause;

  useEffect(() => {
    let timer = null;
    let ratonEnNotificacion = false;

    // Una comprobación ESPERA_MS después del primer movimiento fuera (no se
    // reprograma en cada movimiento, para que actúe aunque el ratón no pare)
    const programar = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (!ratonEnNotificacion) endPause.current();
      }, ESPERA_MS);
    };

    // Solo las notificaciones reciben eventos del ratón dentro del contenedor
    // del Toaster (el contenedor tiene pointer-events: none)
    const onMove = (e) => {
      ratonEnNotificacion = e.target instanceof Element && Boolean(e.target.closest('[data-rht-toaster]'));
      if (!ratonEnNotificacion) programar();
    };
    const onOut = (e) => {
      if (!e.relatedTarget) {
        // El ratón ha salido de la ventana
        ratonEnNotificacion = false;
        programar();
      }
    };
    const onHidden = () => {
      ratonEnNotificacion = false;
      programar();
    };

    document.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseout', onOut);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('blur', onHidden);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('blur', onHidden);
    };
  }, []);

  return null;
};
