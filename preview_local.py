"""本地快速预览脚本（无需 Docker，预览大厅 UI 与全部纯静态游戏）。"""
import http.server
import pathlib
import socketserver

PORT = 8091
BASE = pathlib.Path(__file__).resolve().parent


class PartyHubHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean in ("/ledger", "/ledger/"):
            target = BASE / "hub" / "ledger.html"
        elif clean.startswith("/games/"):
            rel = clean[len("/games/"):].lstrip("/")
            target = BASE / "static-games" / rel
        else:
            rel = clean.lstrip("/")
            target = BASE / "hub" / rel
        if target.is_dir():
            target = target / "index.html"
        return str(target)


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), PartyHubHandler) as httpd:
        print(f"Party Hub 本地预览已启动: http://127.0.0.1:{PORT}/")
        print("注：/arcade/ 和 /werewolf/ 需通过 docker compose 在服务器/Docker 环境中启动。")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
