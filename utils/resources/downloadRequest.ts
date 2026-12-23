export type DownloadRequest = { feature: string; names: string[]; bytes: number; detail: string };
export type ConfirmDownload = (request: DownloadRequest) => Promise<boolean>;
