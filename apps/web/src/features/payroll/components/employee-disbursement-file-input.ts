export function takeSelectedSupportFile(input: {
  files: FileList | null;
  value: string;
}): File | undefined {
  const file = input.files?.[0];
  input.value = '';
  return file;
}
