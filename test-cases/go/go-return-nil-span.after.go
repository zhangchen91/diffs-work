package p

func Start(s *Server) error {
	s.mux = http.NewServeMux()
	s.mux.Handle("/", s.index)
	s.mux.Handle("/api", s.api)
	if s.ln == nil {
		return errors.New("no listener")
	}
	return http.Serve(s.ln, s.mux)
}
