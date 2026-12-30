acode.setPluginInit('example.selection', () => {
  editorManager.editor.commands.addCommand({
    name: 'Показать длину выделения',
    async exec(editor) {
      const selection = await editor.getSelectedText();
      await acode.require('toast')('Символов в выделении — ' + Array.from(selection).length);
    },
  });
});
