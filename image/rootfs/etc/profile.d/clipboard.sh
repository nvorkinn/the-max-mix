# From image/rootfs in the-max-mix; a new image replaces it, so edit it there, not on the Pi.
# shellcheck shell=bash

# Only interactive bash: the functions read the shell's history, and /etc/profile also runs for sh and for scripts.
[ -n "$BASH_VERSION" ] || return 0
case $- in *i*) ;; *) return 0 ;; esac

# Clipboard helpers. Pipe a command into them:
#
#     some command |& cpc
#
# Use |& (or 2>&1 |) to include errors; a plain | copies stdout only.
# The command line is read from shell history, so they only work at an
# interactive prompt, and not on lines that start with a space.

# Shared by cpc and cpm. Sets the caller's p (prompt), cmd (the command line
# in front of the pipe) and out (everything read from stdin).
_cp_capture() {
    # Reconstruct the standard Ubuntu prompt format
    p="${USER}@${HOSTNAME}:${PWD/#$HOME/\~}\$ "

    # The line being run is the newest history entry; drop the entry number
    # and the trailing "| cpc", "|& cpc" or "2>&1 | cpc".
    cmd=$(HISTTIMEFORMAT='' history 1 |
        sed -E '1s/^ *[0-9]+\*? +//; $s/( *2>&1)? *\|&? *cp[cm] *$//')

    # Show the output on screen as it arrives while capturing it. The copy has
    # terminal escape sequences (colours, cursor moves, titles) removed.
    out=$(tee /dev/tty |
        LC_ALL=C sed -E $'s/\e\\[[0-9;?]*[ -/]*[@-~]//g; s/\e\\][^\a]*(\a|\e\\\\)//g')
}

# Show a command's output and copy the prompt, command and output to the Mac clipboard.
cpc() {
    local p cmd out
    _cp_capture

    if [ -n "$out" ]; then
        printf '%s%s\n%s\n' "$p" "$cmd" "$out" | it2copy
    else
        # Handle silent commands without inserting a blank line
        printf '%s%s\n' "$p" "$cmd" | it2copy
    fi
}

# Same as cpc, wrapped in a Markdown bash code block and book-ended with a
# fresh prompt below the output.
# shellcheck disable=SC2016 # the backticks are the Markdown fence, not a command
cpm() {
    local p cmd out
    _cp_capture

    if [ -n "$out" ]; then
        printf '```bash\n%s%s\n%s\n%s\n```\n' "$p" "$cmd" "$out" "$p" | it2copy
    else
        printf '```bash\n%s%s\n%s\n```\n' "$p" "$cmd" "$p" | it2copy
    fi
}
