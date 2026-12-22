# ==========================================
# mk/ksagent.mk — asking about a folder: the model server, the chat page, and its browser check
# Taken in by the root Makefile after mk/ksmd.mk, whose browser lookup the check shares.
# ==========================================

# **The page is built beside the server**, where the opener looks (`KSAGENT` in
# `tools/opener_aim.kspl`): one file, which ksagent's server serves as it is (`--page`). The build
# puts the look (`ksagent/page/chat.css`), the Markdown reader (`ksagent/page/markdown.js`) and
# kssrv's client for the local server inside it.
KSAGENT_PAGE := $(OUT_DIR)/ksagent/chat.html
KSAGENT_CHAT_EXE := $(OUT_DIR)/ksagent_chat.exe

# **ksagent's server**: kssrv's local server for the chat page (`ksagent/server.kspl`). It links no
# OpenSSL.
KSAGENT_SERVER_EXE := $(OUT_DIR)/ksagent_server.exe
$(KSAGENT_SERVER_EXE): $(STAGE1_EXE) $(call kspl_unrecorded,$(GEN_DIR)/ksagent_server)
	$(stop_ksmd_servers)
	@echo "# BUILDING ksagent's server ($(KSAGENT_SERVER_EXE))"
	$(call kspl_build,ksagent/server.kspl,ksagent_server,--emit-deps=$(GEN_DIR)/ksagent_server.deps)
	$(call kspl_dep_rules,$@,$(GEN_DIR)/ksagent_server)
-include $(GEN_DIR)/ksagent_server.d

$(KSAGENT_PAGE): $(STAGE1_EXE) ksagent/page/chat.html ksagent/page/chat.css ksagent/page/markdown.js \
  lib/kssrv/page/bundle.kspl lib/kssrv/page/client.js
	@mkdir -p "$(dir $@)"
	./$(STAGE1_EXE) run lib/kssrv/page/bundle.kspl ksagent/page/chat.html "$@" --from=lib/kssrv/page

$(KSAGENT_CHAT_EXE): $(STAGE1_EXE) $(call kspl_unrecorded,$(GEN_DIR)/ksagent_chat)
	@echo "# BUILDING the launcher that asks about a folder (out/ksagent_chat.exe)"
	$(call kspl_build,tools/ksagent_chat.kspl,ksagent_chat,--emit-deps=$(GEN_DIR)/ksagent_chat.deps)
	$(call kspl_dep_rules,$@,$(GEN_DIR)/ksagent_chat)
-include $(GEN_DIR)/ksagent_chat.d

# **These run targets build their programs, then run the launcher with every option written out**
# ("A run target writes every option out" in `docs/DESIGN-repository.md`). An empty value is a
# setting not given. The launcher makes every choice, such as the model server to start, and
# `./out/ksagent_chat.exe --help` names each default.
## Run|chat|Ask about the files in `DIR=<folder>`: start the model server where none answers, open the chat page, and answer it until Ctrl+C (`MODEL=<file>`, `PORT=<n>`)
chat: $(KSAGENT_EXE) $(KSAGENT_SERVER_EXE) $(KSAGENT_PAGE) $(KSAGENT_CHAT_EXE)
	./$(KSAGENT_CHAT_EXE) --dir=$(call shq,$(DIR)) --model-file=$(call shq,$(MODEL)) --port=$(call shq,$(PORT))

## Run|model-server|Start the model server alone, where `ksagent ask` and `eval` ask, until Ctrl+C; `make chat` needs none (`MODEL=<file>`, `PORT=<n>`)
model-server: $(KSAGENT_CHAT_EXE)
	./$(KSAGENT_CHAT_EXE) --model-only --model-file=$(call shq,$(MODEL)) --port=$(call shq,$(PORT))

# **The launcher's model server first, with no browser** (`tools/tests/chat_launch.mjs`): a stand-in
# takes llama-server's and chat_server's place. **Then the whole path a question takes**: the page
# in a headless Chromium, the launcher with `--show`, ksagent's server, `ksagent watch` and a stand-in model
# server (`tools/tests/chat_page.mjs`). The browser is the one ksmd's checks take. Without one, the
# second half fails or is a SKIP, as `browser-verdict` in ksmd/Makefile decides.
KSAGENT_CHAT_WORK := $(TMP_DIR)/ksagent_chat_test
# Where each half writes every section's seconds (`sectionTimes` in ksmd/tests/browser/times.mjs),
# as `test-ksmd-browser` does: the start of the two files' names.
KSAGENT_CHAT_TIMES := $(abspath $(SUITE_LOG_DIR))/ksagent-chat

## Gates|test-ksagent-chat|Start, reuse and stop the launcher's model server; then ask on ksagent's chat page in a headless Chromium: an answer growing, checked, stopped, Markdown shown safely, and Japanese
test-ksagent-chat: $(KSAGENT_EXE) $(KSAGENT_SERVER_EXE) $(KSAGENT_PAGE) $(KSAGENT_CHAT_EXE)
	@rm -rf "$(KSAGENT_CHAT_WORK)"; \
	KANSO_SECTION_TIMES="$(KSAGENT_CHAT_TIMES)-launch-sections.times" \
	  node tools/tests/chat_launch.mjs "$(KSAGENT_CHAT_EXE)" "$(KSAGENT_CHAT_WORK)/launch" || exit 1; \
	$(MAKE) -s --no-print-directory -C ksmd browser-verdict || exit 1; \
	b="$$($(MAKE) -s --no-print-directory -C ksmd browser-path)"; \
	[ -n "$$b" ] || exit 0; \
	KANSO_SECTION_TIMES="$(KSAGENT_CHAT_TIMES)-page-sections.times" \
	  node tools/tests/chat_page.mjs "$$b" "$(KSAGENT_CHAT_EXE)" "$(KSAGENT_CHAT_WORK)/page" \
	  "$(KSAGENT_PAGE)"
# Where the browser's whole log is copied when it never answers (`launch` in ksmd/tests/browser/cdp.mjs).
test-ksagent-chat: export KANSO_BROWSER_LOG := $(abspath $(LOG_DIR))/browser/test-ksagent-chat.log

.PHONY: chat model-server test-ksagent-chat
