/** A file dropped anywhere on the page: released next to a drop zone, the browser would open it instead of the app */
import { onMounted, onUnmounted, ref } from 'vue';

/** True while a file is being dragged over the page */
export function useDrop(take: (file: File | undefined) => void) {
  const dragging = ref(false);

  function over(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragging.value = true;
  }
  function leave(event: DragEvent): void {
    // Moving from one element to another isn't leaving the page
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
