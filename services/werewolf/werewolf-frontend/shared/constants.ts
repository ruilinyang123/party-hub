const ORIGIN = typeof window !== "undefined" ? window.location.origin : "";

export const CLIENT_BASE_URL = ORIGIN + "/werewolf";
export const SERVER_DOMAIN = ORIGIN;

export const SERVER_BASE_URL = SERVER_DOMAIN + "/werewolf/api";

export const WS_PATH_CLIPED = "/werewolf-ws";
export const WS_PATH = "/werewolf/api" + WS_PATH_CLIPED;

export const IDHeaderName = "player-id";
export const RoomNumberHeaderName = "room-number";
