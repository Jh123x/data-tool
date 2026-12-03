export default function DownloadAsFile(
  fileType: string,
  fileName: string,
  fileContents: string,
) {
  if (fileContents.length === 0) return;
  const mimeTypes: Record<string, string> = {
    json: "application/json",
    csv: "text/csv",
    tsv: "text/tab-separated-values",
  };
  const blob = new Blob([fileContents], {
    type: mimeTypes[fileType] ?? "text/plain",
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName}.${fileType}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
