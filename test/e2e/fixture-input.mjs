// Read one terminal message, including any multiline guidance appended to its first line.
export const readTurn = String.raw`# A terminal receives a long UI request as one bracketed paste followed by Enter.
start=$(printf '\033[200~')
finish=$(printf '\033[201~')
while IFS= read -r line; do
  case "$line" in
    "$start"*)
      line=$(printf '%s' "$line" | cut -c7-)
      while true; do
        case "$line" in *"$finish") break ;; esac
        IFS= read -r next || exit 1
        line="$line
$next"
      done
      line=$(printf '%s' "$line" | sed '$s/......$//') ;;
  esac
`;
