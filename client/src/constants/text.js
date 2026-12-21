export const TEXT = {
  appName: 'Translation Catalog',
  navTranslations: 'Translations',
  pageTitle: 'Translations',

  toolbar: {
    add: '+',
    delete: 'Delete',
    application: 'Application',
    firmware: 'Firmware',
    version: 'Version',
    file: 'File',
    language: 'Language',
    search: 'Search',
    searchPlaceholder: 'Search key, context, source...',
    allFiles: 'Select a file',
    allLanguages: 'Select language',
    noOptions: 'No options',
  },

  table: {
    key: 'Key',
    sourceGroup: 'Source language',
    targetGroup: 'Target language',
    text: 'Text',
    empty: 'No entries to display. Upload a .ts file or select a file to preview.',
    loading: 'Loading entries...',
  },

  pagination: {
    previous: 'Previous',
    next: 'Next',
    page: 'Page',
    of: 'of',
    rows: 'rows',
  },

  footer: {
    apply: 'Apply',
  },

  upload: {
    title: 'Upload .ts file',
    application: 'Application',
    firmware: 'Firmware',
    version: 'Version',
    versionPlaceholder: 'e.g. 1.0.0',
    file: '.ts file',
    cancel: 'Cancel',
    submit: 'Upload',
    uploading: 'Uploading...',
    hint: 'The source language is read from the TS file and must exist in Languages.',
  },

  confirmDelete: {
    title: 'Delete file',
    message: 'Delete the selected file and all its entries? This cannot be undone.',
    cancel: 'Cancel',
    confirm: 'Delete',
    deleting: 'Deleting...',
  },

  messages: {
    uploadSuccess: 'File uploaded successfully.',
    deleteSuccess: 'File deleted.',
    loadError: 'Failed to load data.',
    uploadError: 'Failed to upload file.',
    deleteError: 'Failed to delete file.',
    missingApp: 'Select an application.',
    missingFirmware: 'Select a firmware.',
    missingVersion: 'Enter a version.',
    missingFile: 'Choose a .ts file to upload.',
    invalidExtension: 'Only .ts files are allowed.',
    fileTooLarge: (maxMb) => `File is too large. Maximum size is ${maxMb} MB.`,
    invalidXml: 'The selected file is not well-formed XML.',
    invalidRoot: 'The root XML element must be <TS>.',
    emptyFile: 'The selected file is empty.',
    noFileSelected: 'Select a file to delete.',
  },
};

export const CONFIG = {
  MAX_UPLOAD_MB: 10,
  PAGE_SIZE: 25,
};
