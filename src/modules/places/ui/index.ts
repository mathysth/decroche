/** Écrans du module « Studios et lieux » : les blocs de la fiche */
import { defineUiModule } from '../../../sdk/ui';
import RecordBody from './record/RecordBody.vue';

export default defineUiModule({ id: 'places', slots: { 'record-body': RecordBody } });
