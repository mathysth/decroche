/** Un fichier déposé n'importe où dans la page : lâché à côté d'une zone, le navigateur l'ouvrirait à la place de l'appli */
import { onMounted, onUnmounted, ref } from 'vue';

/** Vrai pendant qu'un fichier passe au-dessus de la page */
export function useDrop(take: (file: File | undefined) => void) {
  const dragging = ref(false);

  function over(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragging.value = true;
  }
  function leave(event: DragEvent): void {
    // Passer d'un élément à un autre n'est pas quitter la page
    if (!event.relatedTarget) dragging.value = false;
  }
  function drop(event: DragEvent): void {
    if (!dragging.value) return;
    event.preventDefault();
    dragging.value = false;
    take(event.dataTransfer?.files[0]);
  }
  onMounted(() => {
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
  });
  onUnmounted(() => {
    window.removeEventListener('dragover', over);
    window.removeEventListener('dragleave', leave);
    window.removeEventListener('drop', drop);
  });

  return dragging;
}
