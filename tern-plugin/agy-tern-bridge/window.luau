-- Optional Tern companion bridge for agy-tern.
-- Handles Tern-intercepted shortcuts (image paste, Ctrl+Home/End scroll, and
-- overlay-aware Ctrl+A) without modifying Tern themes or patching JS bundles.

local function contains_ci(haystack: string?, needle: string): boolean
	if not haystack or haystack == "" then
		return false
	end
	return string.find(string.lower(haystack), string.lower(needle), 1, true) ~= nil
end

local function is_agy_tern(pane): boolean
	if not pane then
		return false
	end
	if contains_ci(pane.title, "agy-tern") then
		return true
	end
	if contains_ci(pane.program, "agy-tern") then
		return true
	end
	if pane.running and contains_ci(pane.running.line, "agy-tern") then
		return true
	end
	return false
end

local function has_surface_overlay(cx, pane_id: number): boolean
	local ok_surf, surf = pcall(function()
		return cx.session:surface(pane_id, { depth = 1 })
	end)
	return ok_surf and surf ~= nil and type(surf) ~= "string" and surf.layer ~= nil
end

local function parse_linux_mimes(stdout: string): (boolean, boolean)
	local has_image = false
	local has_text = false
	for line in string.gmatch(stdout, "[^\r\n]+") do
		local mime = string.lower(string.gsub(line, "^%s*(.-)%s*$", "%1"))
		if mime == "image/png" or mime == "image/jpeg" or mime == "image/webp" or mime == "image/gif" then
			has_image = true
		elseif
			mime == "text/plain"
			or mime == "text/plain;charset=utf-8"
			or mime == "utf8_string"
			or mime == "text/uri-list"
		then
			has_text = true
		end
	end
	return has_image, has_text
end

local function parse_macos_clipboard_info(stdout: string): (boolean, boolean)
	local lower = string.lower(stdout)
	local has_image = string.find(lower, "pngf", 1, true) ~= nil
		or string.find(lower, "tiff", 1, true) ~= nil
		or string.find(lower, "jpeg", 1, true) ~= nil
	local has_text = string.find(lower, "utf8", 1, true) ~= nil
		or string.find(lower, "utf16", 1, true) ~= nil
		or string.find(lower, "class string", 1, true) ~= nil
	return has_image, has_text
end

local function finish_paste_probe(has_image: boolean, has_text: boolean, target_id: number, cb_cx)
	if has_image and not has_text then
		local focused_id = cb_cx.session:focused()
		if focused_id == target_id then
			-- Trigger agy-tern's Alt+V native clipboard image attachment handler.
			cb_cx:run(target_id, string.char(27) .. "v")
			return
		end
	end
	cb_cx:command("paste")
end

tern.override("paste", function(cx): boolean?
	local pane_id = cx.session:focused()
	if not pane_id then
		return false
	end
	local pane = cx.session:pane(pane_id)
	if not is_agy_tern(pane) then
		return false
	end

	local os_name = if tern.runtime then tern.runtime.os else nil
	if os_name == "windows" then
		tern.process.run({
			"powershell.exe",
			"-STA",
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			'Add-Type -AssemblyName System.Windows.Forms; if ([System.Windows.Forms.Clipboard]::ContainsImage()) { "IMAGE" } elseif ([System.Windows.Forms.Clipboard]::ContainsText()) { "TEXT" }',
		}, { timeout_ms = 1200 }, function(res, cb_cx)
			if not cb_cx then
				return
			end
			if res.status == 0 then
				local out = string.upper(res.stdout or "")
				local has_image = string.find(out, "IMAGE", 1, true) ~= nil
				local has_text = string.find(out, "TEXT", 1, true) ~= nil
				finish_paste_probe(has_image, has_text, pane_id, cb_cx)
			else
				cb_cx:command("paste")
			end
		end)
		return true
	end

	local wayland = tern.getenv("WAYLAND_DISPLAY")
	local display = tern.getenv("DISPLAY")

	if wayland and wayland ~= "" then
		tern.process.run({ "wl-paste", "--list-types" }, { timeout_ms = 1000 }, function(res, cb_cx)
			if not cb_cx then
				return
			end
			if res.status == 0 then
				local has_image, has_text = parse_linux_mimes(res.stdout)
				finish_paste_probe(has_image, has_text, pane_id, cb_cx)
				return
			end
			tern.process.run(
				{ "xclip", "-selection", "clipboard", "-t", "TARGETS", "-o" },
				{ timeout_ms = 1000 },
				function(xres, x_cx)
					if not x_cx then
						return
					end
					if xres.status == 0 then
						local has_image, has_text = parse_linux_mimes(xres.stdout)
						finish_paste_probe(has_image, has_text, pane_id, x_cx)
					else
						x_cx:command("paste")
					end
				end
			)
		end)
		return true
	end

	if display and display ~= "" then
		tern.process.run(
			{ "xclip", "-selection", "clipboard", "-t", "TARGETS", "-o" },
			{ timeout_ms = 1000 },
			function(res, cb_cx)
				if not cb_cx then
					return
				end
				if res.status == 0 then
					local has_image, has_text = parse_linux_mimes(res.stdout)
					finish_paste_probe(has_image, has_text, pane_id, cb_cx)
				else
					cb_cx:command("paste")
				end
			end
		)
		return true
	end

	if os_name == nil or os_name == "macos" then
		-- macOS fallback via osascript clipboard inspection.
		tern.process.run({ "osascript", "-e", "clipboard info" }, { timeout_ms = 1000 }, function(res, cb_cx)
			if not cb_cx then
				return
			end
			if res.status == 0 then
				local has_image, has_text = parse_macos_clipboard_info(res.stdout)
				finish_paste_probe(has_image, has_text, pane_id, cb_cx)
			else
				cb_cx:command("paste")
			end
		end)
		return true
	end

	return false
end)

local function action_available(cx, id: string): boolean
	local ok, info = pcall(function()
		return cx.actions:describe(id)
	end)
	return ok and info ~= nil and info.available == true
end

local function run_select_all(cx)
	local ok = pcall(function()
		cx:action("edit.select_all")
	end)
	if not ok then
		pcall(function()
			cx:action("select_all")
		end)
	end
end

tern.command({
	id = "ctrl-a",
	title = "Smart Select All (agy-tern)",
	run = function(cx)
		if action_available(cx, "find_newer") or action_available(cx, "find_older") then
			run_select_all(cx)
			return
		end

		local pane_id = cx.session:focused()
		if not pane_id then
			run_select_all(cx)
			return
		end

		local pane = cx.session:pane(pane_id)
		if is_agy_tern(pane) then
			if has_surface_overlay(cx, pane_id) then
				run_select_all(cx)
				return
			end
			-- Kitty CSI-u Meta+A selects all draft text inside agy-tern composer.
			cx:run(pane_id, string.char(27) .. "[97;9u")
			return
		end

		if pane and (pane.kind == "terminal" or pane.kind == "agent" or pane.kind == "plugin") then
			if (pane.kind == "agent" or pane.kind == "plugin") and has_surface_overlay(cx, pane_id) then
				run_select_all(cx)
				return
			end
			pcall(function()
				cx:run(pane_id, string.char(1))
			end)
			return
		end

		run_select_all(cx)
	end,
})

local function override_agy_scroll(action: string, seq: string)
	tern.override(action, function(cx): boolean?
		local pane_id = cx.session:focused()
		if not pane_id then
			return false
		end
		local pane = cx.session:pane(pane_id)
		if not is_agy_tern(pane) or has_surface_overlay(cx, pane_id) then
			return false
		end
		cx:run(pane_id, seq)
		return true
	end)
end

override_agy_scroll("scroll_top", string.char(27) .. "[1;5H")
override_agy_scroll("scroll_bottom", string.char(27) .. "[1;5F")

-- Mission Control: register a native icon, track all live agy-tern panes across tabs,
-- expose the agy-deck widget bar item + hover card, and provide 1-click pane focus.
pcall(function()
	tern.chrome.program_icon("agy-tern", "tern")
end)

type DeckEntry = {
	id: number,
	workspace: string,
	title: string,
	state: string,
	focused: boolean,
}

local deck_entries: { DeckEntry } = {}
local deck_signature = ""

local function path_basename(path: string?): string
	if not path or path == "" then
		return "workspace"
	end
	local trimmed = string.gsub(path, "[/\\]+$", "")
	if trimmed == "" then
		return "/"
	end
	local name = string.match(trimmed, "([^/\\]+)$")
	return name or trimmed
end

local function normalize_agent_state(raw_state: any, pane: any): string
	if raw_state == "waiting_input" or raw_state == "blocked" then
		return "waiting_input"
	end
	if raw_state == "working" then
		return "working"
	end
	if raw_state == "exited" then
		return "exited"
	end
	if pane and pane.title then
		if contains_ci(pane.title, "approval") or contains_ci(pane.title, "waiting") then
			return "waiting_input"
		end
		if contains_ci(pane.title, "working") or contains_ci(pane.title, "thinking") then
			return "working"
		end
	end
	return "idle"
end

local function refresh_deck(cx)
	local ok_panes, panes = pcall(function()
		return cx.session:panes()
	end)
	if not ok_panes or type(panes) ~= "table" then
		return
	end

	local focused_id = nil
	pcall(function()
		focused_id = cx.session:focused()
	end)

	local agent_state_by_pane: { [number]: string } = {}
	local ok_agents, agents = pcall(function()
		return cx.agents:list()
	end)
	if ok_agents and type(agents) == "table" then
		for _, item in agents do
			if type(item) == "table" and type(item.pane) == "number" and type(item.state) == "string" then
				agent_state_by_pane[item.pane] = item.state
			end
		end
	end

	local next_entries: { DeckEntry } = {}
	for _, pane in panes do
		if is_agy_tern(pane) and type(pane.id) == "number" then
			local state = normalize_agent_state(agent_state_by_pane[pane.id], pane)
			local title = if type(pane.title) == "string" and pane.title ~= "" then pane.title else "agy-tern"
			local workspace = path_basename(if type(pane.cwd) == "string" then pane.cwd else nil)
			table.insert(next_entries, {
				id = pane.id,
				workspace = workspace,
				title = title,
				state = state,
				focused = focused_id == pane.id,
			})
		end
	end

	table.sort(next_entries, function(a, b)
		local rank = function(st: string): number
			if st == "waiting_input" then
				return 0
			elseif st == "working" then
				return 1
			elseif st == "idle" then
				return 2
			end
			return 3
		end
		local ra = rank(a.state)
		local rb = rank(b.state)
		if ra ~= rb then
			return ra < rb
		end
		return a.id < b.id
	end)

	local sig_parts: { string } = {}
	for _, entry in next_entries do
		table.insert(sig_parts, tostring(entry.id) .. ":" .. entry.state .. ":" .. entry.workspace .. ":" .. (if entry.focused then "1" else "0"))
	end
	local next_sig = table.concat(sig_parts, "|")
	deck_entries = next_entries
	if next_sig ~= deck_signature then
		deck_signature = next_sig
		pcall(function()
			tern.chrome.refresh()
		end)
	end
end

local function state_label_and_tone(state: string): (string, string)
	if state == "waiting_input" then
		return "Waiting for approval", "warn"
	elseif state == "working" then
		return "Working", "accent"
	elseif state == "exited" then
		return "Exited", "error"
	end
	return "Idle", "muted"
end

tern.chrome.widget("agy-deck", {
	name = "Antigravity Deck",
	description = "Live status of all agy-tern panes with 1-click focus",
	icon = "tern",
	render = function(_focused_pane)
		if #deck_entries == 0 then
			return nil
		end
		local waiting = 0
		local working = 0
		local rows = {}
		for _, entry in deck_entries do
			if entry.state == "waiting_input" then
				waiting += 1
			elseif entry.state == "working" then
				working += 1
			end
			local status_label, tone = state_label_and_tone(entry.state)
			local text = if entry.focused then status_label .. " (active)" else status_label
			table.insert(rows, {
				id = tostring(entry.id),
				label = entry.workspace,
				text = text,
				tone = tone,
				actions = {
					{ id = "focus", label = if entry.focused then "Focused" else "Focus" },
				},
			})
		end
		local summary = tostring(#deck_entries) .. " agy"
		local bar_tone = "muted"
		if waiting > 0 then
			summary = summary .. " (" .. tostring(waiting) .. " waiting)"
			bar_tone = "warn"
		elseif working > 0 then
			summary = summary .. " (" .. tostring(working) .. " working)"
			bar_tone = "accent"
		end
		return {
			text = summary,
			tone = bar_tone,
			card = rows,
		}
	end,
})

tern.on("widget_action", function(ev, cx): boolean?
	if not ev or ev.widget ~= "agy-deck" then
		return false
	end
	if ev.act == "focus" then
		local pane_id = tonumber(ev.row)
		if pane_id then
			pcall(function()
				cx.layout:focus(pane_id)
			end)
			refresh_deck(cx)
			return true
		end
	end
	return false
end)

tern.command({
	id = "focus-waiting",
	title = "Jump to waiting agy-tern pane",
	icon = "tern",
	run = function(cx)
		refresh_deck(cx)
		if #deck_entries == 0 then
			pcall(function()
				cx:toast("info", "No active agy-tern panes found")
			end)
			return
		end
		local focused_id = nil
		pcall(function()
			focused_id = cx.session:focused()
		end)
		local target = nil
		for _, entry in deck_entries do
			if entry.state == "waiting_input" and entry.id ~= focused_id then
				target = entry
				break
			end
		end
		if not target then
			for _, entry in deck_entries do
				if entry.state == "working" and entry.id ~= focused_id then
					target = entry
					break
				end
			end
		end
		if not target then
			for _, entry in deck_entries do
				if entry.id ~= focused_id then
					target = entry
					break
				end
			end
		end
		if not target then
			target = deck_entries[1]
		end
		if target then
			pcall(function()
				cx.layout:focus(target.id)
			end)
			refresh_deck(cx)
		end
	end,
})

tern.on("window_start", function(cx)
	refresh_deck(cx)
end)

tern.on("pane_created", function(_ev, cx)
	refresh_deck(cx)
end)

tern.on("pane_closed", function(_ev, cx)
	refresh_deck(cx)
end)

tern.on("focus", function(_ev, cx)
	refresh_deck(cx)
end)

tern.on("title", function(_ev, cx)
	refresh_deck(cx)
end)

tern.on("cwd", function(_ev, cx)
	refresh_deck(cx)
end)

tern.on("agent_state", function(_ev, cx)
	refresh_deck(cx)
end)

tern.on("agent_finished", function(_ev, cx)
	refresh_deck(cx)
end)

-- Carly orchestrator integration: allow Tern's Carly meta-agent to inspect, focus,
-- dispatch prompts to, and launch parallel git-worktree agy-tern panes.
if tern.carly then
	tern.carly.export("list_panes", {
		sig = "() -> { { pane: number, workspace: string, title: string, state: string, focused: boolean } }",
		doc = "List every live agy-tern pane in this Tern window with its workspace, title, and live state (waiting_input, working, idle).",
	}, function(cx, _call)
		refresh_deck(cx)
		local out = {}
		for _, entry in deck_entries do
			table.insert(out, {
				pane = entry.id,
				workspace = entry.workspace,
				title = entry.title,
				state = entry.state,
				focused = entry.focused,
			})
		end
		return out
	end)

	tern.carly.export("focus_waiting", {
		sig = "() -> { focused: number?, state: string? }",
		doc = "Focus the next agy-tern pane awaiting tool approval (or working if none are waiting).",
	}, function(cx, _call)
		refresh_deck(cx)
		local focused_id = nil
		pcall(function()
			focused_id = cx.session:focused()
		end)
		local target = nil
		for _, entry in deck_entries do
			if entry.state == "waiting_input" and entry.id ~= focused_id then
				target = entry
				break
			end
		end
		if not target then
			for _, entry in deck_entries do
				if entry.state == "working" and entry.id ~= focused_id then
					target = entry
					break
				end
			end
		end
		if not target then
			target = deck_entries[1]
		end
		if not target then
			return { focused = nil, state = nil }
		end
		pcall(function()
			cx.layout:focus(target.id)
		end)
		refresh_deck(cx)
		return { focused = target.id, state = target.state }
	end)

	local function sanitize_dispatch_prompt(raw: string): string
		local no_ctrl = string.gsub(raw, "[%z\1-\8\11-\31\127]", "")
		local single_line = string.gsub(no_ctrl, "[\r\n]+", " ")
		return (string.gsub(single_line, "^%s*(.-)%s*$", "%1"))
	end

	local function validate_worktree_branch_name(raw: any): (string?, string?)
		if type(raw) ~= "string" then
			return nil, nil
		end
		local branch = string.gsub(raw, "^%s*(.-)%s*$", "%1")
		if branch == "" or #branch > 120 then
			return nil, nil
		end
		local first = string.sub(branch, 1, 1)
		local last = string.sub(branch, -1)
		if first == "-" or first == "/" or last == "/" or last == "." then
			return nil, nil
		end
		if
			string.find(branch, "..", 1, true)
			or string.find(branch, "@{", 1, true)
			or string.find(branch, "//", 1, true)
			or string.find(branch, "[%c%s~^:?*%[\\]")
		then
			return nil, nil
		end
		local slug = string.gsub(branch, "[^%w%._%-]+", "-")
		slug = string.gsub(slug, "%-+", "-")
		slug = string.gsub(slug, "^[%-%.]+", "")
		slug = string.gsub(slug, "[%-%.]+$", "")
		slug = string.sub(slug, 1, 64)
		if slug == "" then
			return nil, nil
		end
		return branch, slug
	end

	tern.carly.export("dispatch", {
		sig = "(pane_id: number, prompt: string) -> { ok: boolean, pane: number, error: string? }",
		doc = "Submit a prompt to a running agy-tern pane by pane id.",
	}, function(pane_id, prompt, cx, _call)
		if type(pane_id) ~= "number" or type(prompt) ~= "string" or prompt == "" then
			return { ok = false, pane = 0, error = "pane_id (number) and non-empty prompt (string) are required" }
		end
		local ok_ask = pcall(function()
			cx.agents:ask(pane_id, prompt)
		end)
		if ok_ask then
			return { ok = true, pane = pane_id }
		end
		local safe_prompt = sanitize_dispatch_prompt(prompt)
		if safe_prompt == "" then
			return { ok = false, pane = pane_id, error = "prompt contained no printable text" }
		end
		local ok_run, err = pcall(function()
			cx:run(pane_id, safe_prompt .. "\r")
		end)
		if ok_run then
			return { ok = true, pane = pane_id }
		end
		return { ok = false, pane = pane_id, error = tostring(err) }
	end)

	tern.carly.export("open_worktree", {
		sig = "(branch: string, cwd: string?) -> { ok: boolean, path: string?, error: string? }",
		doc = "Create a sibling git worktree for branch and launch a parallel agy-tern session in a new Tern tab.",
	}, function(branch, cwd, cx, call)
		local clean_branch, slug = validate_worktree_branch_name(branch)
		if not clean_branch or not slug then
			return { ok = false, error = "invalid branch name" }
		end
		branch = clean_branch
		local base_cwd = cwd
		if type(base_cwd) ~= "string" or base_cwd == "" then
			local focused_id = cx.session:focused()
			local focused_pane = if focused_id then cx.session:pane(focused_id) else nil
			base_cwd = if focused_pane and type(focused_pane.cwd) == "string" then focused_pane.cwd else nil
		end
		if not base_cwd or base_cwd == "" then
			return { ok = false, error = "could not resolve workspace directory" }
		end
		tern.process.run({ "git", "-C", base_cwd, "rev-parse", "--show-toplevel" }, { timeout_ms = 5000 }, function(top_res, _top_cx)
			if top_res.status ~= 0 then
				call:reply({ ok = false, error = "not a git repository" })
				return
			end
			local top = string.gsub(top_res.stdout, "[%s/\\]+$", "")
			local sep = if string.find(top, "\\", 1, true) and not string.find(top, "/", 1, true) then "\\" else "/"
			local parent = string.match(top, "^(.*)[/\\][^/\\]+$") or "."
			local repo = string.match(top, "([^/\\]+)$") or "repo"
			local wt_path = parent .. sep .. repo .. "-wt-" .. slug
			tern.process.run({ "git", "-C", top, "worktree", "add", "-b", branch, wt_path }, { timeout_ms = 15000 }, function(wt_res, _wt_cx)
				if wt_res.status ~= 0 then
					call:reply({ ok = false, error = string.gsub(wt_res.stderr, "%s+$", "") })
					return
				end
				tern.process.run({ "tern", "new", "tab", "--cwd", wt_path, "--", "agy-tern" }, { timeout_ms = 5000 }, function(tab_res, _tab_cx)
					if tab_res.status ~= 0 then
						call:reply({ ok = false, path = wt_path, error = string.gsub(tab_res.stderr, "%s+$", "") })
						return
					end
					call:reply({ ok = true, path = wt_path })
				end)
			end)
		end)
		return call:wait(25000)
	end)

	tern.carly.context(function(cx)
		refresh_deck(cx)
		if #deck_entries == 0 then
			return nil
		end
		local waiting = 0
		local working = 0
		for _, entry in deck_entries do
			if entry.state == "waiting_input" then
				waiting += 1
			elseif entry.state == "working" then
				working += 1
			end
		end
		return "agy-tern panes: "
			.. tostring(#deck_entries)
			.. " total ("
			.. tostring(waiting)
			.. " waiting_input, "
			.. tostring(working)
			.. " working)"
	end)
end
