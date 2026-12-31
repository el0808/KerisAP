# Shared by the bash test harnesses. Call after initializing the sources array.
keris_append_host_sources() {
    local dir="$1" source
    for source in "$dir"/*.swift; do
        if [[ -f "$source" && "${source##*/}" != Main.swift ]]; then
            sources+=("$source")
        fi
    done
}
