export const EditorAPI = {
  getState: () => ({}),
  getLegacy: (): Record<string, any> => ({
    insertTextAtSelection: (text: string) => {
      console.log('Dummy insertTextAtSelection:', text);
    },
    clearWorkbook: () => {
      console.log('Dummy clearWorkbook');
    },
    clearPresentation: () => {
      console.log('Dummy clearPresentation');
    }
  })
};
