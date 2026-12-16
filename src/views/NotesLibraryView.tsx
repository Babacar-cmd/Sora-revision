import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from './components/ui/primitives';
import { NotesWorkspace } from './components/subject/NotesWorkspace';

export function NotesLibraryPage() {
  const [searchParams] = useSearchParams();
  const [newNoteTrigger, setNewNoteTrigger] = useState(0);

  const rawNoteId = searchParams.get('noteId');
  const initialNoteId = rawNoteId && /^\d+$/.test(rawNoteId) ? Number(rawNoteId) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 print:hidden sm:flex-row sm:items-end dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-3xl">
            Mes notes
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Toutes tes notes de cours rassemblées au même endroit, classées par matière et prêtes à être relues.
          </p>
        </div>

        <div className="shrink-0">
          <Button
            variant="primary"
            size="md"
            onClick={() => setNewNoteTrigger((n) => n + 1)}
            className="w-full whitespace-nowrap sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>Nouvelle note</span>
          </Button>
        </div>
      </div>

      <NotesWorkspace initialNoteId={initialNoteId} newNoteTrigger={newNoteTrigger} />
    </div>
  );
}
