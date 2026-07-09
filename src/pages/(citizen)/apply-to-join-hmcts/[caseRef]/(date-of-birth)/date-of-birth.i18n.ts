export const en = (params: { minAge: number }) => ({
  title: "What is your date of birth?",
  hint: "For example, 27 3 1990",
  legend: "Date of birth",
  errors: {
    required: "Enter your date of birth",
    invalid: "Date of birth must be a real date",
    future: "Date of birth must be in the past",
    tooYoung: `You must be at least ${params.minAge} years old to apply`
  }
});

export const cy = (params: { minAge: number }) => ({
  title: "Beth yw eich dyddiad geni?",
  hint: "Er enghraifft, 27 3 1990",
  legend: "Dyddiad geni",
  errors: {
    required: "Rhowch eich dyddiad geni",
    invalid: "Rhaid i'r dyddiad geni fod yn ddyddiad go iawn",
    future: "Rhaid i'r dyddiad geni fod yn y gorffennol",
    tooYoung: `Rhaid i chi fod o leiaf ${params.minAge} oed i wneud cais`
  }
});
