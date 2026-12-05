import { crudController } from './backend/crud-controller.mjs';
import { journalService } from './backend/journal-service.mjs';

export function journalApi(path, kind) {
  return crudController(path, (db, owner) => journalService(db, owner, kind));
}
