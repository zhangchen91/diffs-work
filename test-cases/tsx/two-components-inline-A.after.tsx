export function LoginForm({ onLogin }: Props) {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    onLogin(String(data.get('email')), String(data.get('password')));
  };
  return <form onSubmit={(e) => handleSubmit(e)}>{fields}</form>;
}

export function SignupForm({ onSignup }: Props) {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    onSignup(String(data.get('email')), String(data.get('password')));
  };
  return <form onSubmit={(e) => handleSubmit(e)}>{fields}</form>;
}
