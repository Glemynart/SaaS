import { takeSelectedSupportFile } from './employee-disbursement-file-input';

describe('takeSelectedSupportFile', () => {
  it('returns the file and resets the input so the same file can be retried', () => {
    const file = new File(['synthetic support'], 'support.pdf', { type: 'application/pdf' });
    const input = {
      files: [file] as unknown as FileList,
      value: 'C:\\fakepath\\support.pdf',
    };

    expect(takeSelectedSupportFile(input)).toBe(file);
    expect(input.value).toBe('');
  });

  it('resets the input when selection is cleared', () => {
    const input = { files: null, value: 'C:\\fakepath\\support.pdf' };

    expect(takeSelectedSupportFile(input)).toBeUndefined();
    expect(input.value).toBe('');
  });
});
