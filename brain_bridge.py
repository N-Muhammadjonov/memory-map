#!/usr/bin/env python3
"""Zero-dependency stdio tool bridge (MCP-compatible) for Xotira 3D Brain."""

from __future__ import annotations

import json
import sys
from typing import Any

from brain_sdk import XotiraBrain

TOOLS = [
    {
        "name": "memory_recall",
        "description": "Search short facts from the shared vault. Open the linked note only when more detail is needed.",
        "inputSchema": {"type": "object", "required": ["query"], "properties": {
            "query": {"type": "string"}, "limit": {"type": "integer", "default": 10},
        }},
    },
    {
        "name": "memory_retain",
        "description": "Send a short fact to the vault owner's review inbox. Include a note ID when the fact came from a note.",
        "inputSchema": {"type": "object", "required": ["text"], "properties": {
            "text": {"type": "string", "maxLength": 600}, "note_id": {"type": "string"},
        }},
    },
    {
        "name": "memory_daily_brief",
        "description": "Read the latest nightly brief of approved facts from the shared vault.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "xotira_get_context",
        "description": "Retrieve GraphRAG context from the user's Xotira 3D Second Brain (matching notes + 1-hop linked neighbors).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Question, topic, or keywords to retrieve context for"},
                "max_chars": {"type": "integer", "default": 12000},
                "hops": {"type": "integer", "default": 1},
            },
            "required": ["query"],
        },
    },
    {
        "name": "xotira_search",
        "description": "Search notes and files in Xotira Brain with relevance scoring, snippets, and backlinks.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "tag": {"type": "string", "default": ""},
                "limit": {"type": "integer", "default": 8},
            },
            "required": ["query"],
        },
    },
    {
        "name": "xotira_read_note",
        "description": "Read the full Markdown content, tags, and links of a specific Xotira note by ID.",
        "inputSchema": {
            "type": "object",
            "properties": {"note_id": {"type": "string"}},
            "required": ["note_id"],
        },
    },
    {
        "name": "xotira_create_note",
        "description": "Propose a new Markdown note for the user to approve in Xotira.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "body": {"type": "string"},
                "tags": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["title", "body"],
        },
    },
    {
        "name": "xotira_append_note",
        "description": "Propose adding Markdown to an existing note for the user to approve in Xotira.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "note_id": {"type": "string"},
                "text": {"type": "string"},
            },
            "required": ["note_id", "text"],
        },
    },
    {
        "name": "xotira_brain_stats",
        "description": "Get an overview of Xotira Brain: note/file/link counts, clusters, tags, and top hub notes.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


def send(msg: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def handle_tool(brain: XotiraBrain, name: str, args: dict[str, Any]) -> str:
    if name == "memory_recall":
        return json.dumps(brain.recall(str(args.get("query", "")), int(args.get("limit", 10))), ensure_ascii=False)
    if name == "memory_retain":
        return json.dumps(brain.retain(args.get("text"), args.get("note_id")), ensure_ascii=False)
    if name == "memory_daily_brief":
        return json.dumps(brain.brief(), ensure_ascii=False)
    if name == "xotira_get_context":
        result = brain.context_pack(
            str(args.get("query", "")),
            max_chars=int(args.get("max_chars", 12000)),
            hops=int(args.get("hops", 1)),
        )
        return json.dumps(result, ensure_ascii=False)
    if name == "xotira_search":
        res = brain.search(str(args.get("query", "")), tag=str(args.get("tag", "")), limit=int(args.get("limit", 8)))
        return json.dumps(res, ensure_ascii=False, indent=2)
    if name == "xotira_read_note":
        return json.dumps(brain.read_note(str(args["note_id"])), ensure_ascii=False, indent=2)
    if name == "xotira_create_note":
        res = brain.save_note(str(args["title"]), str(args.get("body", "")), list(args.get("tags", [])))
        return json.dumps(res, ensure_ascii=False, indent=2)
    if name == "xotira_append_note":
        res = brain.append_note(str(args["note_id"]), str(args.get("text", "")))
        return json.dumps(res, ensure_ascii=False, indent=2)
    if name == "xotira_brain_stats":
        return json.dumps(brain.stats(), ensure_ascii=False, indent=2)
    raise ValueError(f"Unknown tool: {name}")


SUPPORTED_PROTOCOLS = ("2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25")


def rpc_response(brain: XotiraBrain, request: dict, protocol: str) -> dict | None:
    call = request.get("method")
    answer = {"jsonrpc": "2.0", "id": request.get("id")}
    params = request.get("params", {})
    if request.get("jsonrpc") != "2.0" or not isinstance(params, dict) or not isinstance(call, str):
        return {**answer, "error": {"code": -32600, "message": "Invalid request"}}
    if call.startswith("notifications/") and "id" not in request:
        return None
    if "id" not in request:
        return {**answer, "error": {"code": -32600, "message": "Missing request ID"}}
    if call == "initialize":
        offered = params.get("protocolVersion")
        if offered in SUPPORTED_PROTOCOLS:
            protocol = offered
        answer["result"] = {"protocolVersion": protocol, "capabilities": {"tools": {}},
                            "serverInfo": {"name": "memory-map", "version": "1.0.0"}}
    elif call == "tools/list":
        answer["result"] = {"tools": TOOLS}
    elif call == "ping":
        answer["result"] = {}
    elif call == "tools/call":
        try:
            content = handle_tool(brain, params["name"], dict(params.get("arguments", {})))
            answer["result"] = {"content": [{"type": "text", "text": content}]}
        except (KeyError, TypeError, ValueError, OSError) as error:
            answer["result"] = {"content": [{"type": "text", "text": str(error)}], "isError": True}
    else:
        answer["error"] = {"code": -32601, "message": "Method not found"}
    return answer


def main() -> None:
    brain = XotiraBrain()
    for line in sys.stdin:
        try:
            request = json.loads(line)
        except ValueError:
            continue
        if isinstance(request, dict) and (response := rpc_response(brain, request, "2024-11-05")) is not None:
            send(response)


if __name__ == "__main__":
    main()
