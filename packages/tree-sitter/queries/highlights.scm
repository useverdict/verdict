["if" "and" "or" "not" "declare" "const" "let" "test" "assert" "query" "commit" "delete" "verify" "assume"] @keyword
(set_comparison) @keyword
(tag) @attribute
["@data_invariant" "@tag" "@database" "@profile" "@context" "@table" "@where" "@primary_key"] @attribute
(comment) @comment
(string) @string
(integer) @number
(boolean) @boolean
"null" @constant.builtin
(pred_name) @function
(type_name) @type
((ident_value) @constant (#not-match? @constant "^\""))
(label) @label
(runtime_constant) @constant
(var_name) @variable
(declaration_type ["_" "*"] @variable.builtin)
(anonymous_variable ["_" "*"] @variable.builtin)
(demand_variable "?" @operator)
(property_name) @property
(fact_declaration_annotation (identifier) @property)
(where_comparison (identifier) @property)
(comp_op) @operator
(where_comparison ["==" "!="] @operator)
(runtime_const_declaration "=" @operator)
(runtime_assignment "=" @operator)
(query_statement "?" @operator)
(assertion_statement "?" @operator)
["," ";" ":" "."] @punctuation.delimiter
["(" ")" "{" "}"] @punctuation.bracket
