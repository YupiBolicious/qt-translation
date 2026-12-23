import { useState } from 'react';
import { apiClient } from '../api/client.js';

export function useEditTarget({ showError, showSuccess, reloadEntries }) {
  const [editingTranslationId, setEditingTranslationId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [savingTranslationId, setSavingTranslationId] = useState(null);

  const startEditTarget = (row) => {
    if (!row?.translationId) return;
    setEditingTranslationId(row.translationId);
    setEditingText(row.targetText || '');
  };

  const cancelEditTarget = () => {
    setEditingTranslationId(null);
    setEditingText('');
  };

  const resetEditTarget = () => {
    setEditingTranslationId(null);
    setEditingText('');
  };

  const saveEditTarget = async (row) => {
    if (!row?.translationId) return;
    setSavingTranslationId(row.translationId);
    try {
      await apiClient.updateTranslation({ id: row.translationId, translatedText: editingText });
      showSuccess('Target translation updated.');
      resetEditTarget();
      await reloadEntries();
    } catch (err) {
      showError(err.message || 'Failed to update translation.');
    } finally {
      setSavingTranslationId(null);
    }
  };

  return {
    editingTranslationId,
    editingText,
    savingTranslationId,
    setEditingText,
    startEditTarget,
    cancelEditTarget,
    saveEditTarget,
    resetEditTarget,
  };
}
