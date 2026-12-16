// A program is one command per line, executed in order. Blank lines are
// allowed anywhere; whitespace inside a command never spans lines.
Program
= BlankLines head:HelpedCommand tail:(Newline BlankLines HelpedCommand)* BlankLines {
	return [head, ...tail.map(t => t[2])]
}

Newline "newline"
= _ ("\r\n" / "\n" / "\r")

BlankLines
= (_ Newline)* _

HelpedCommand
= cmd:(MetaCommand / Definition / Command) _ help:"?"? {
	if (help) {
    	return {
        	action: "help",
            target: cmd
        }
    }
    else return cmd
}

MetaCommand
= "#" _ cmd:([^? \t\n\r]*) args:([ ]+ MetaArg+)* {
	return {
    	action: "meta",
        target: cmd.reduce((a, x) => a + x),
        args: args.flatMap(x => x[1])
    }
}

MetaArg
= [^ \n\r?]+ {
	return text()
}

// `name := ( commands )` defines a group template; its body is one or more
// commands, which may span lines inside the parens. Definitions in a body
// are local to it. `name(a, b) := ( commands )` gives it arguments
Definition
= name:Identifier args:FormalArgs? _ ":=" _ "(" BlankLines head:BodyLine tail:(Newline BlankLines BodyLine)* BlankLines ")" {
	return {
    action: "define",
    name,
    args: args ?? [],
    body: [head, ...tail.map(t => t[2])]
  }
}

FormalArgs "argument names"
= "(" _ head:Identifier tail:(_ "," _ Identifier)* _ ")" {
	return [head, ...tail.map(t => t[3])]
}

BodyLine
= Definition / Command

Command
= head:ParameterizedTerm tail:(_ TargetedConnector _ Command _)* {
    return [head, ...tail.flatMap(t => [t[1], ...t[3]])]
}

TargetedConnector
  = outlet:Outlet? _ c:Connector _ inlet:Inlet? {
  	return {
    	...c,
      ...inlet,
      ...outlet
    }
  }

Connector "connector"
  = c:("<" / "=" / ">") {
  
  const lbls = {
  	'<': '1M',
    '=': '11',
    '>': 'M1'
  }
  
  return {
  	action: 'connect',
    type: lbls[c]
  }
}

ParameterizedTerm
  = t:Term _ p:ParamList? {
  	return { ...t, params: p }
  }

ParamList
  = head:Param tail:(_ Param)* {
  	return [head, ...tail.map(e => e[1])]
  }

Param "param"
  = "@" name:Identifier _ "=" _ value:ParamExpression {
  	// `written`: the value as typed, shown in the param's field
  	return { name, value, written: text().replace(/^@[^=]*=\s*/, '') }
  }

// param values are a small expression tree that exec.ts evaluates itself:
// the built page's CSP forbids eval
ParamExpression "param expression"
  = head:ParamTerm tail:(_ ("+" / "-") _ ParamTerm)* {
  	return tail.reduce((left, e) => ({ type: 'binary', op: e[1], left, right: e[3] }), head)
  }

ParamTerm "param term"
  = head:ParamUnary tail:(_ ("*" / "/" ) _ ParamUnary)* {
  	return tail.reduce((left, e) => ({ type: 'binary', op: e[1], left, right: e[3] }), head)
  }

// unary minus binds looser than `^` (`-2^2` is -4) and is allowed in an
// exponent (`2^-1`); `C-1` is still a note, matched before this
ParamUnary "param unary"
  = "-" _ expr:ParamUnary { return { type: 'negate', expr } }
  / ParamExp

ParamExp "param exponential"
  = head:ParamFactor tail:(_ ( "^" ) _ (ParamFactor / ParamUnary))* {
  	return tail.reduce((left, e) => ({ type: 'binary', op: '^', left, right: e[3] }), head)
  }

ParamFactor "param factor"
  = "(" _ exp:ParamExpression _ ")" unit:Unit? {
  	return unit ? { type: 'unit', unit, expr: exp } : exp
  } / ParamValue

// a unit or a note is glued to what it follows and must end the word, so
// `C4b` falls through to the symbol instead of half-matching
ParamValue
  = Note
  / value:(Float / Integer) unit:Unit? {
  	const num = { type: 'number', value }
  	return unit ? { type: 'unit', unit, expr: num } : num
  }
  / name:("n" / "z" / "r") !IdentifierChar { return { type: 'variable', name } }
  / ParamSymbol

Unit "unit"
  = unit:("ms"i / "s"i / "hz"i / "bpm"i / "%") !IdentifierChar {
  	return unit.toLowerCase()
  }

// the octave is mandatory, so `C-1` can only be a note (C alone isn't one)
// and `C4-1` is C4 minus 1
Note "note"
  = letter:[a-gA-G] accidental:("#" / "b")? octave:$("-"? [0-9]+) !IdentifierChar {
  	return { type: 'note', letter, accidental, octave: parseInt(octave, 10) }
  }

// a param value on its own, as typed into a param's field in the UI
ParamInput
  = _ value:ParamExpression _ {
  	return value
  }

// an option of the param (`saw`), or an argument of the definition around it
ParamSymbol
  = id:Identifier {
  	return { type: 'symbol', value: id }
  }

Term
  = c:(Selector / Creator)

Inlet
  = l:Identifier _ "{" {
  	return {
    	inlet: l
    }
  }

Outlet
  = "}" _ l:Identifier {
  	return {
    	outlet: l
    }
  }

Selector "selector"
  = "$" n:NodeDefinition {
  	return {
    	action: 'select',
    	...n
    }
  }

Creator "creator"
  = quantity:( (Integer / Identifier) _ "*" _ )? n:Instance {
    // a name is an argument of the definition around it
    const q = (quantity && quantity[0]) ?? 1
  	return {
    	action: 'create',
        quantity: q,
        ...n
    }
  }


// a node type or a definition, with the definition's arguments
Instance
  = node:Identifier args:CallArgs? label:Label? {
  	return {
    	node,
        args: args ?? [],
        label
    }
  }

CallArgs "arguments"
  = "(" _ head:CallArg tail:(_ "," _ CallArg)* _ ")" {
  	return [head, ...tail.map(t => t[3])]
  }

// a lone name may be either: which one depends on what it's used for
CallArg
  = expr:ParamExpression &(_ [,)]) {
  	return { type: 'value', expr }
  }
  / node:Instance _ params:ParamList? {
  	return { type: 'module', node: node.node, args: node.args, label: node.label, params }
  }

NodeDefinition "node definition"
  = node:Identifier label:Label? {
  	return {
    	node,
        label
    }
  }
  / label:Label {
  	return {
    	node: null,
        label
    }
  }

Label "label"
  = ":" id:Identifier { return id }

// no sign: a minus is ParamUnary's
Float "float"
  = [0-9]* "." [0-9]* {
  	return parseFloat(text())
  }

Integer "integer"
  = _ [0-9]+ { return parseInt(text(), 10); }

Identifier "identifier"
  = [a-zA-Z_][a-zA-Z0-9_-]* { return text() }

// no `-` here: `C4-1` and `n-1` are subtractions
IdentifierChar
  = [a-zA-Z0-9_]

_ "whitespace"
  = [ \t]*