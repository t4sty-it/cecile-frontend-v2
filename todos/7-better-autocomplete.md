---
status: done
type: feature
tags:
  - untagged
---
# better autocomplete

Offer param names autocomplete when typing "@" or "}"

TBD: what about "{" ?

Done for `@` (settable params of the creator before it), `@param=` (the param's
options) and `}` (outputs of the term before it, selectors included).
`{` is left out: the inlet name is typed before the node it belongs to, so
there's nothing to look its inlets up on yet.
