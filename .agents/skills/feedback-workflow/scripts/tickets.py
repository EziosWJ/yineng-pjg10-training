"""Read tickets for the current Git checkout from the local Paseo board."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlencode, urlsplit
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def common(root):
    path = subprocess.check_output(
        ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
        text=True, stderr=subprocess.DEVNULL,
    )
    return Path(path.strip()).resolve()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--id", type=int)
    group.add_argument("--status", default="in_progress,in_review")
    args = parser.parse_args()
    home = Path(os.environ.get("PASEO_HOME") or Path.home() / ".paseo")
    cfg = json.loads((home / "plugin-settings/paseo-feedback-plugin/feedback-board.json").read_text())["values"]
    repo = common(".")
    matches = set()
    for mapping in cfg["projectRepoMap"]:
        root = Path(mapping["repoPath"]).expanduser()
        if not root.is_absolute() or not root.is_dir():
            continue
        try:
            if common(root) == repo:
                matches.add(mapping["project"])
        except subprocess.CalledProcessError:
            continue
    if args.project:
        matches &= {args.project}
    if len(matches) != 1 or matches & {"", "all", "*"}:
        parser.error("请核对 Paseo 仓库映射，多项目时指定 --project")
    project = matches.pop()
    url = urlsplit(cfg["boardUrl"])
    if (url.scheme not in ("http", "https") or url.hostname not in ("127.0.0.1", "::1", "localhost")
            or url.username is not None or url.path not in ("", "/") or url.query or url.fragment):
        parser.error("仅支持本机看板地址")
    base = f"{url.scheme}://{url.netloc}/api/v1/tickets"
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

    def read(suffix):
        request = urllib.request.Request(base + suffix)
        if cfg.get("apiToken"):
            request.add_unredirected_header("Authorization", "Bearer " + cfg["apiToken"])
        with client.open(request, timeout=15) as response:
            return json.load(response)

    def select(item, fields):
        if item["project"] != project:
            parser.error("工单不属于当前项目")
        return {key: item[key] for key in fields.split() if key in item}

    fields = "id project status title updated_at reopened_at"
    if args.id is not None:
        if args.id <= 0:
            parser.error("工单号必须为正整数")
        item = read(f"/{args.id}")
        if item["id"] != args.id:
            parser.error("工单号不一致")
        result = select(item, fields + " description category severity")
        result["answers"] = (item.get("metadata") or {}).get("form")
        result["comments"] = [c.get("body") for c in item.get("comments") or []]
    else:
        if not set(args.status.split(",")) <= {"pending","in_progress","in_review","resolved","rejected"}:
            parser.error("未知工单状态")
        rows = {}
        while True:
            page = read("?" + urlencode(dict(project=project, status=args.status, limit=100, offset=len(rows))))
            before = len(rows)
            for item in page["items"]:
                rows[item["id"]] = select(item, fields)
            if len(rows) >= page["total"]:
                break
            if len(rows) == before:
                parser.error("分页未前进，请重新查询")
        result = dict(project=project, total=len(rows), items=list(rows.values()))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"读取失败，请检查 Git、Paseo 设置及看板连接 ({type(error).__name__})")
