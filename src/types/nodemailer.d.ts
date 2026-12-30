/** The part of nodemailer that Bulsa uses. */
declare module "nodemailer" {
  type Mail = { from: string; to: string; subject: string; text: string; html: string };
  type Options = { host: string; port: number; secure: boolean; auth: { user: string; pass: string }; connectionTimeout?: number; socketTimeout?: number };
  export function createTransport(options: Options | string): { sendMail(mail: Mail): Promise<unknown>; verify(): Promise<true>; close(): void };
}
