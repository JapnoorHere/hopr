/** What people reach through tunnels most, with the port each one listens on. */
export interface Preset {
  name: string;
  port: number;
}

export const PRESETS: Preset[] = [
  { name: "PostgreSQL", port: 5432 },
  { name: "MySQL", port: 3306 },
  { name: "Redis", port: 6379 },
  { name: "MongoDB", port: 27017 },
  { name: "Web page", port: 80 },
  { name: "Remote Desktop", port: 3389 },
];

const WEB = new Set([80, 443, 3000, 3001, 4200, 5000, 5173, 8000, 8080, 8443, 8888, 9000, 9090]);

/** Whether a browser can probably show what is on this port. */
export const isWeb = (port: number) => WEB.has(port);

/** The address to open in a browser. */
export const webUrl = (at: string, port: number) =>
  `${port === 443 || port === 8443 ? "https" : "http"}://${at}`;
