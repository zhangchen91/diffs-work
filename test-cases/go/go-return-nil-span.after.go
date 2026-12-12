package p

func Start(s *Server) error {
	if err := s.routes(); err != nil {
		return err
	}
	if s.ln == nil {
		return errors.New("no listener")
	}
	return http.Serve(s.ln, s.mux)
}

func (s *Server) routes() error {
	s.mux = http.NewServeMux()
	s.mux.Handle("/", s.index)
	s.mux.Handle("/api", s.api)
	return nil
}
