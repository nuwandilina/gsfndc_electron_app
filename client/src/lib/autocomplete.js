// Latest-request-wins debounce shared by remote employee autocomplete fields.
export function createAutocomplete({ fetchSuggestions, onChange, delay = 200 }) {
  let version = 0, timer;
  function cancel() {
    version++;
    clearTimeout(timer);
    timer = null;
    onChange([], '');
  }
  function search(value) {
    cancel();
    const query = value.trim(), request = version;
    if (!query) return;
    timer = setTimeout(async () => {
      timer = null;
      onChange([], 'loading');
      try {
        const matches = await fetchSuggestions(query);
        if (request === version) onChange(matches, matches.length ? 'ready' : 'empty');
      } catch {
        if (request === version) onChange([], 'error');
      }
    }, delay);
  }
  return { search, cancel };
}
